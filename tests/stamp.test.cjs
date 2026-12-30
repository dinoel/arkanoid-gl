'use strict';
// node --test tests/stamp.test.cjs — у каждого скрипта на страницах свежая метка содержимого (tools/stamp.cjs):
// иначе после выкладки браузер соберёт игру из новой страницы и старых скриптов.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, PAGES, CHAIN, stamp } = require('../tools/stamp.cjs');

for (const page of PAGES) test('метки скриптов свежие: ' + page, () => {
  const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
  assert.ok(html === stamp(html), 'скрипты изменились — запусти node tools/stamp.cjs');
  const local = html.match(/<script src="(?:js|debug|trance)\/[^"]+"/g) || [];
  assert.ok(local.length > 5 && local.every(s => /\?v=[0-9a-f]{8}"$/.test(s)), 'метка есть у каждого скрипта');
});

for (const file of CHAIN) test('метки скриптов свежие: ' + file, () => {
  const code = fs.readFileSync(path.join(ROOT, file), 'utf8');
  assert.ok(code === stamp(code), 'скрипты изменились — запусти node tools/stamp.cjs');
  assert.ok(/\?v=[0-9a-f]{8}'/.test(code) && !/v=0{8}/.test(code), 'метка есть');
});
