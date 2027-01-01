'use strict';
// npx --yes eslint@9.39.1 -c tools/eslint.config.cjs js debug trance
// Не про стиль: только то, что сломает игру на ходу. Скрипты связаны через window.AK, и опечатка в имени видна, лишь
// когда до строки дойдёт дело, — так игра замирала, когда Колосс бросал первый камень.
const browser = ['window', 'document', 'navigator', 'location', 'localStorage', 'performance', 'console', 'fetch', 'matchMedia',
  'requestAnimationFrame', 'getComputedStyle', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Image',
  'createImageBitmap', 'NodeFilter', 'URL', 'URLSearchParams', 'addEventListener', 'innerWidth', 'innerHeight', 'screen',
  'devicePixelRatio', 'PerformanceObserver', 'MediaRecorder', 'CompressionStream', 'FileReader', 'File', 'Blob', 'Response',
  'TextEncoder'];
module.exports = [{ ignores: ['trance/compose.js', 'trance/theme.js', 'trance/synth.js'] }, { // эти — из генератора, как есть
  files: ['**/*.js'],
  languageOptions: { ecmaVersion: 2024, sourceType: 'script', globals: Object.fromEntries(browser.map(n => [n, 'readonly'])) },
  rules: Object.fromEntries(['no-undef', 'no-const-assign', 'no-func-assign', 'no-dupe-keys', 'no-dupe-args', 'no-dupe-else-if',
    'no-unreachable', 'no-self-assign', 'no-obj-calls', 'no-unsafe-negation', 'valid-typeof', 'use-isnan'].map(n => [n, 'error'])),
}, { // транс и его фоновый поток
  files: ['trance/*.js'],
  languageOptions: { globals: Object.fromEntries(['Worker', 'AudioBuffer', 'AudioParam', 'history', 'self', 'importScripts', 'postMessage', 'compose', 'autom', 'SYN', 'HIVE'].map(n => [n, 'readonly'])) },
}];
