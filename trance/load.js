'use strict';
// Проба за ссылкой ?trance=1: первое море играет транс из генератора автора вместо оркестра. Без ссылки отсюда не
// грузится ничего, а в сборку для Poki не попадает и этот файл (tools/poki-build.cjs).
(function () {
  const q = new URLSearchParams(location.search);
  if (!q.has('trance') || q.get('trance') === '0') return;
  // проба — про первое море: с него и начинаем, если ссылка не называет другого места (js/main.js)
  if (!['level', 'sea', 'boss', 'gear', 'puzzle', 'event', 'floor', 'wave'].some(k => q.has(k))) {
    q.set('level', 1);
    history.replaceState(history.state, '', location.pathname + '?' + q + location.hash);
  }
  const s = document.createElement('script');
  s.src = 'trance/trance.js?v=a79e53e8';
  document.head.append(s);
})();
