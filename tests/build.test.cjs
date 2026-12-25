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
  for (const n of names) assert.match(n, /^(index\.html|game\.js|art\/[\w-]+\.(svg|webp|png)|audio\/[\w-]+\/[\w#-]+\.mp3)$/, 'лишний файл');
  const outside = [...(html + code).matchAll(/https?:\/\/[^"'`\s)]+/g)].map(m => m[0]).filter(u => !u.startsWith('http://www.w3.org/'));
  assert.deepEqual(outside, ['https://game-cdn.poki.com/scripts/v2/poki-sdk.js'], 'наружу — только SDK');
  assert.doesNotMatch(html + code, /arkanoid/i);
  assert.doesNotMatch(html, /[А-Яа-яЁё]/, 'страница на английском');
  // всё, на что ссылается страница и чем играет музыка, лежит в сборке
  for (const m of html.matchAll(/(?:(?:src|href)="|url\()([^"#:)]+)[")]/g)) assert.ok(names.includes(m[1]), m[1]);
  assert.ok(names.includes('art/fish.webp') && names.includes('art/reef.webp'), 'картины из стилей и из кода');
  assert.ok(names.filter(n => n.endsWith('.mp3')).length > 50, 'звуки на месте');
  const size = fs.statSync(ZIP).size;
  assert.ok(size < 4e6, 'архив меньше 4 МБ, а он ' + size);
  assert.equal(fs.readFileSync(path.join(OUT, 'index.html'), 'utf8'), html);
});
