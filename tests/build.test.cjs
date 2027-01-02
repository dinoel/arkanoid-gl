'use strict';
// Сборка для Poki (tools/poki-build.cjs): в архиве только игра, без чужих адресов, прежнего имени и лишнего веса.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { build, OUT, ZIP } = require('../tools/poki-build.cjs');

test('сборка для Poki: состав, адреса, имя, размер', () => {
  const list = build(), names = list.map(f => f[0]);
  const text = name => list.find(f => f[0] === name)[1].toString('utf8');
  const html = text('index.html'), code = text('game.js');
  assert.equal(names[0], 'index.html');
  for (const n of names) assert.match(n, /^(index\.html|(game|tracks|hive)\.js|art\/((patch|geode|disco)\/)?[\w-]+\.(svg|webp|png)|audio\/\w+\.mp3)$/, 'лишний файл');
  const outside = [...(html + code).matchAll(/https?:\/\/[^"'`\s)]+/g)].map(m => m[0]).filter(u => !u.startsWith('http://www.w3.org/'));
  assert.deepEqual(outside, ['https://game-cdn.poki.com/scripts/v2/poki-sdk.js'], 'наружу — только SDK');
  assert.doesNotMatch(html + code, /arkanoid/i);
  assert.doesNotMatch(html + code, /recorder|Запись игры/i, 'запись игры — только на нашем сайте');
  assert.doesNotMatch(html, /[А-Яа-яЁё]/, 'страница на английском');
  // музыка морей: фоновый поток лежит рядом, и в нём есть всё, что он раньше подгружал
  assert.match(code, /["'`]tracks\.js["'`]/);
  // ноты живого корабля — отдельно: поток берёт их, только когда он прилетел
  assert.deepEqual([...(code + text('tracks.js')).matchAll(/importScripts\((.*?)\)/g)].map(m => m[1].slice(1, -1)), ['hive.js']); assert.ok(names.includes('hive.js') && /колыбельная/i.test(text('hive.js')));
  assert.ok(!/\.\.\/trance/.test(code + text('tracks.js')) && /function compose/.test(text('tracks.js')) && /function SYN/.test(text('tracks.js')));
  // всё, на что ссылается страница и чем играет музыка, лежит в сборке
  for (const m of html.matchAll(/(?:(?:src|href)="|url\()([^"#:)]+)[")]/g)) assert.ok(names.includes(m[1]), m[1]);
  assert.ok(names.includes('art/fish.webp') && names.includes('art/reef.webp'), 'картины из стилей и из кода');
  const tapes = fs.readdirSync(path.join(__dirname, '..', 'audio')).filter(f => f.endsWith('.mp3'));
  assert.ok(tapes.length >= 30 && tapes.every(f => names.includes('audio/' + f)), 'записи музыки на месте');
  const size = fs.statSync(ZIP).size;
  // из них 3,8 МБ — записи музыки: они едут по частям, по мере надобности, и начало игры не задерживают
  // Нашивки — отдельно: их грузит только страница «Нашивки» и плашка, по одной картинке (проверяет browser-badges.cjs)
  const patches = list.filter(f => f[0].startsWith('art/patch/')).reduce((n, f) => n + f[1].length, 0);
  assert.ok(patches < 1.1e6, 'картинки нашивок меньше 1,1 МБ, а они ' + patches);
  // Прожекторы — тоже по одной картинке, своя у каждой пары морей: на уровень едет не больше 120 КБ (js/lamps-draw.js)
  const lamps = list.filter(f => f[0].startsWith('art/spot-'));
  assert.ok(lamps.length === 5 && lamps.every(f => f[1].length < 120e3), 'пять картинок прожекторов легче 120 КБ: ' + lamps.map(f => f[1].length));
  // Глыба с коньком — картинки одного уровня: едут, когда открыт список головоломок
  const geode = list.filter(f => f[0].startsWith('art/geode/')).map(f => f[0].slice(10)), stones = list.filter(f => f[0].startsWith('art/geode/')).reduce((n, f) => n + f[1].length, 0);
  const wanted = fs.readFileSync(path.join(__dirname, '..', 'js', 'geode-gl.js'), 'utf8').match(/FILES = \[(.*?)\]/)[1].match(/[\w-]+\.\w+/g);
  assert.deepEqual(geode.sort(), wanted.sort(), 'картинки глыбы: все, что просит код, и ни одной лишней');
  assert.ok(stones < 1.4e6, 'картинки глыбы легче 1,4 МБ, а они ' + stones);
  // Бальный зал с зеркальным шаром — так же
  const hall = list.filter(f => f[0].startsWith('art/disco/')), rooms = hall.reduce((n, f) => n + f[1].length, 0);
  const asked = fs.readFileSync(path.join(__dirname, '..', 'js', 'disco-gl.js'), 'utf8').match(/FILES = \[.*?\]|\bfiles: \[.*?\]/g).flatMap(t => t.match(/[\w-]+\.\w+/g)); // FILES — зал, files — гости
  assert.deepEqual(hall.map(f => f[0].slice(10)).sort(), asked.sort(), 'картинки зала: все, что просит код, и ни одной лишней');
  assert.ok(rooms < 1.55e6, 'картинки зала легче 1,55 МБ, а они ' + rooms);
  // Живой корабль: лист плоти едет в режиме кораблей, пока идёт первый из них; стены желудка, кладки и лёгких — когда живой уже на экране
  const meat = list.find(f => f[0] === 'art/flesh.webp')[1].length; assert.ok(meat < 0.56e6, 'лист плоти легче 560 КБ, а он ' + meat);
  const walls = list.find(f => f[0] === 'art/body.webp')[1].length; assert.ok(walls < 0.68e6, 'стены тела и рана изнутри легче 680 КБ, а они ' + walls);
  // Моря и боссов играет транс (tracks.js), их оркестровые пьесы — запасные: записи, нужные только им, обычно никто не грузит
  const spare = ['harpsi', 'syn'], window = { AK: {} };
  require('node:vm').runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'score.js'), 'utf8'), { window, AK: window.AK });
  const score = window.AK.Score; assert.ok(score.sea1 && score.puzzle);
  for (const name in score) if (!/^(sea|boss)\d/.test(name)) assert.ok(!spare.some(t => new RegExp('["+@]' + t + '\\b').test(JSON.stringify(score[name]))), 'запись из пьесы ' + name + ' уже не запасная');
  const song = list.find(f => f[0] === 'hive.js')[1].length, later = song + patches + stones + rooms + meat + walls + lamps.reduce((n, f) => n + f[1].length, 0) + list.filter(f => spare.some(t => f[0] === `audio/${t}.mp3`)).reduce((n, f) => n + f[1].length, 0);
  // Сторож, а не цель: не прошёл — ничего не ужимать и не урезать, а сказать автору игры и остановиться
  assert.ok(size - later < 10e6, 'архив без нашивок, прожекторов, глыбы, зала, плоти, стен её тела, её песни и запасных записей меньше 10 МБ, а он ' + (size - later));
  assert.equal(fs.readFileSync(path.join(OUT, 'index.html'), 'utf8'), html);
});

test('в описании для Poki столько головоломок, сколько их в игре', () => {
  const { game } = require('./headless.cjs'), said = fs.readFileSync(path.join(__dirname, '..', 'submission', 'README.md'), 'utf8').match(/(\w+)\s+(?:> )?hand-made/);
  assert.equal(said?.[1], String(game(1).Levels.length));
});
