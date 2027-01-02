'use strict';
// node tools/poki-build.cjs — чистая сборка для Poki: папка dist/poki и архив dist/brick-tide.zip, который
// загружают в Poki for Developers. В ней только то, что нужно игроку: страница, один сжатый скрипт, картинки и звуки.
// Скрипты сжимают esbuild и terser; их на время ставит npx, в самом проекте зависимостей по-прежнему нет.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { execFileSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'dist', 'poki'), ZIP = path.join(ROOT, 'dist', 'brick-tide.zip');
const ESBUILD = 'esbuild@0.28.2', TERSER = 'terser@5.44.1', TARGET = 'es2020';
const SCRIPT = /<script src="((?:js|trance)\/[\w-]+\.js)(?:\?v=\w*)?"><\/script>\n?/g;

function minify(code, how = ['--target=' + TARGET]) {
  const windows = process.platform === 'win32';
  return execFileSync(windows ? 'npx.cmd' : 'npx', ['--yes', ESBUILD, '--minify', ...how, '--charset=utf8', '--legal-comments=none'],
    { input: code, encoding: 'utf8', maxBuffer: 1 << 26, shell: windows, stdio: ['pipe', 'pipe', 'inherit'] });
}
// Второй проход: terser сворачивает то, что esbuild оставляет как есть, — скрипт легче ещё на 6 %
function squeeze(code) {
  const windows = process.platform === 'win32';
  return execFileSync(windows ? 'npx.cmd' : 'npx', ['--yes', TERSER, '--ecma', '2020', '--compress', 'passes=2', '--mangle', '--format', 'ascii_only=false,comments=false'],
    { input: code, encoding: 'utf8', maxBuffer: 1 << 26, shell: windows, stdio: ['pipe', 'pipe', 'inherit'] });
}
function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap(e => (e.isDirectory() ? files(path.join(dir, e.name)) : path.join(dir, e.name)));
}
// Шейдеры — и целые, и их общие части (flesh-gl.js, geode-gl.js) — без пробелов вокруг знаков, лишних нулей в числах (0.35 → .35, 1.0 → 1.)
// и переводов строк. Строки с # не трогаем, как и перевод строки у подстановки: в ней может быть своя строка с #, — и после precision:
// туда renderer.js сам вставляет #define. Минус перед подстановкой
// тоже остаётся как есть: число в ней может само быть с минусом
const GLSL = /`(?=#version|\s*(?:#define|uniform|const|float|vec[234]|mat[23]|in|out|struct)\s)[^`]*`/g;
function tight(code) {
  const line = s => (s[0] === '#' ? s : s.replace(/ *([=*/<>?:,;(){}&|]) */g, '$1').replace(/([\w)\].]) ([+-]) (?=[\w(])/g, '$1$2')
    .replace(/(^|[^\w.])0(\.\d*[1-9])/g, '$1$2').replace(/((?:^|[^\w.])\d+\.)0+(?![\w.])/g, '$1'));
  const join = (a, b, edge) => a + (edge || a.endsWith('precision highp float;') || a.slice(a.lastIndexOf('\n') + 1)[0] === '#' || b[0] === '#' ? '\n' : /\w$/.test(a) && /^\w/.test(b) ? ' ' : '') + b;
  return code.replace(GLSL, shader => shader.split(/(\$\{[^}]*\})/).map((part, i) => (i % 2 ? part : part.split('\n').map(line).reduce((a, b, n, all) => join(a, b, n === 1 || n === all.length - 1)))).join(''));
}
// В начале записи — подпись программы, которая её сжала (ID3); игре она не нужна, сам звук начинается за ней
function untag(mp3) {
  if (mp3.toString('latin1', 0, 3) !== 'ID3') return mp3;
  return mp3.subarray(10 + (mp3[6] << 21 | mp3[7] << 14 | mp3[8] << 7 | mp3[9]));
}
// Архив без сторонних программ; время в нём постоянное, так что из одних исходников выходит один и тот же файл
function zip(list) {
  const parts = [], central = [];
  let at = 0;
  for (const [name, data] of list) {
    // чем чаще архиватор начинает новую таблицу (memLevel), тем лучше одним файлам и хуже другим — берём лучшее
    const packed = [5, 6, 7, 8, 9].map(memLevel => zlib.deflateRawSync(data, { level: 9, memLevel })).reduce((a, b) => (b.length < a.length ? b : a)), n = Buffer.from(name);
    const head = Buffer.alloc(26);
    head.writeUInt16LE(20, 0); head.writeUInt16LE(0x800, 2); head.writeUInt16LE(8, 4);
    head.writeUInt16LE(0, 6); head.writeUInt16LE(0x5c21, 8); // 1 января 2026
    head.writeUInt32LE(zlib.crc32(data), 10); head.writeUInt32LE(packed.length, 14); head.writeUInt32LE(data.length, 18);
    head.writeUInt16LE(n.length, 22);
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), head, n, packed);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(at, 10);
    central.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), head, tail, n);
    at += 30 + n.length + packed.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(18);
  end.writeUInt16LE(list.length, 4); end.writeUInt16LE(list.length, 6);
  end.writeUInt32LE(dir.length, 8); end.writeUInt32LE(at, 12);
  return Buffer.concat([...parts, dir, Buffer.from('PK\x05\x06', 'latin1'), end]);
}

function build() {
  // запись игры для разбора тормозов (debug/) — только на нашем сайте
  const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/\r\n/g, '\n').replace(/<script src="debug\/[^\n]*\n/g, '');
  const scripts = [...page.matchAll(SCRIPT)].map(m => m[1]);
  // Пояснения и отступы внутри шейдеров — для esbuild часть строки, так что их убираем сами
  const code = scripts.map(f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/(^|\s)\/\/ [^\n`]*[А-Яа-яЁё][^\n`]*/g, '$1').replace(/^[ \t]+/gm, '')).map(tight).join('\n;\n')
    .replace(/'\.\.\/trance\/worker\.js[^']*'/, "'tracks.js'");
  // Фоновый поток музыки морей — отдельный файл: в нём сразу и сочинитель, и синтез
  const crew = fs.readFileSync(path.join(ROOT, 'trance', 'worker.js'), 'utf8'), parts = [...crew.matchAll(/'\.\.\/(trance\/\w+\.js)/g)].map(m => m[1]), LATER = 'trance/hive.js', read = f => fs.readFileSync(path.join(ROOT, f), 'utf8'), band = parts.filter(f => f !== LATER).map(read);
  // пьесу живого корабля поток подгрузит сам, когда тот прилетит: она — отдельно
  const tracks = [...band, crew.replace(/^importScripts.*$/m, '').replace(/'\.\.\/trance\/hive\.js[^']*'/, "'hive.js'")].join('\n;\n');
  const html = page.replace(SCRIPT, '').replace('</body>', '<script src="game.js"></script>\n</body>')
    .replace(/(<style>)([\s\S]*?)(<\/style>)/, (all, open, css, close) => open + minify(css, ['--loader=css']).trim() + close)
    .replace(/^\s+/gm, '');
  const assets = [...new Set([...html.matchAll(/(?:(?:src|href)="|url\()(art\/[^")]+)/g), ...code.matchAll(/'(art\/[\w-]+\.\w+)'/g)].map(m => m[1]))];
  // Нашивки, картинки жеоды и бального зала код собирает из имени папки, поэтому они едут целиком
  const patches = ['patch', 'geode', 'disco'].flatMap(d => files(path.join(ROOT, 'art', d))).map(f => path.relative(ROOT, f).split(path.sep).join('/')).filter(f => !assets.includes(f));
  const sounds = files(path.join(ROOT, 'audio')).filter(f => f.endsWith('.mp3')).map(f => path.relative(ROOT, f).split(path.sep).join('/'));
  const list = [
    ['index.html', Buffer.from(html)],
    ['game.js', Buffer.from(squeeze(minify(code)))],
    ['tracks.js', Buffer.from(minify(tracks))], ['hive.js', Buffer.from(minify(read(LATER)))],
    ...[...assets, ...patches].map(f => [f, fs.readFileSync(path.join(ROOT, f))]),
    ...sounds.map(f => [f, untag(fs.readFileSync(path.join(ROOT, f)))]),
  ];
  fs.rmSync(OUT, { recursive: true, force: true });
  for (const [name, data] of list) {
    fs.mkdirSync(path.dirname(path.join(OUT, name)), { recursive: true });
    fs.writeFileSync(path.join(OUT, name), data);
  }
  fs.writeFileSync(ZIP, zip(list));
  return list;
}
module.exports = { OUT, ZIP, build };

if (require.main === module) {
  const list = build(), kb = n => Math.round(n / 1024) + ' КБ';
  for (const [name, data] of list.slice(0, 5)) console.log(name.padEnd(16), kb(data.length));
  console.log(`…всего файлов: ${list.length}, архив dist/brick-tide.zip — ${kb(fs.statSync(ZIP).size)}`);
}
