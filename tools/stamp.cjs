'use strict';
// node tools/stamp.cjs — ставит в index.html и music.html метки содержимого к скриптам: js/main.js?v=1a2b3c4d.
// GitHub Pages разрешает браузеру хранить файлы минут десять, каждый отдельно. Без меток к новой странице после
// выкладки доставались старые скрипты из памяти браузера, и игра собиралась из двух версий сразу.
// Запускать после правок в js/ и debug/; забытое ловит tests/stamp.test.cjs.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ROOT = path.resolve(__dirname, '..');
const PAGES = ['index.html', 'music.html'];
// Скрипты, которые зовут другие скрипты: порядок — от последнего к первому, метка каждого зависит от следующих
const CHAIN = ['trance/worker.js', 'trance/trance.js', 'trance/load.js'];

// Концы строк не считаем: git в Windows меняет их сам
const mark = file => crypto.createHash('sha1')
  .update(fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n')).digest('hex').slice(0, 8);
const stamp = html => html.replace(/(<script src=")((?:js|debug|trance)\/[\w-]+\.js)(?:\?v=\w*)?(")/g, (m, a, file, b) => `${a}${file}?v=${mark(file)}${b}`)
  .replace(/('(?:\.\.\/)?)(trance\/[\w-]+\.js)\?v=\w*(')/g, (m, a, file, b) => `${a}${file}?v=${mark(file)}${b}`);

module.exports = { ROOT, PAGES, CHAIN, stamp };

if (require.main === module) {
  for (const page of [...CHAIN, ...PAGES]) {
    const file = path.join(ROOT, page), was = fs.readFileSync(file, 'utf8'), now = stamp(was);
    if (now !== was) fs.writeFileSync(file, now);
    console.log(page + (now === was ? ': метки свежие' : ': метки обновлены'));
  }
}
