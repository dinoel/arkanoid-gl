'use strict';
// Полный экран на телефоне: без строки адреса и панели браузера. Включают его значком в меню или строкой в паузе, и выбор запоминается.
// Сам браузер впускает на весь экран только в ответ на касание, поэтому в следующий раз игра развернётся с первого касания в меню или
// на паузе — но не посреди игры: поле переехало бы из-под пальца.
//
// Не предлагаем там, где это не сработает или не нам решать: в браузере iPhone (не умеет), на компьютере (есть F11) и на
// чужой странице — на Poki свой полный экран, его даёт сам портал.
(function (AK) {
  const page = document.documentElement;
  const can = !!document.fullscreenEnabled && !!page.requestFullscreen && window.self === window.top && matchMedia('(pointer: coarse)').matches;
  const SETTLE = 350; // мс: вырез под камеру телефон сообщает чуть позже самого размера
  let ours = false; // выходим сами, а не жестом «назад»
  const F = AK.Full = {
    can,
    get on() { return !!document.fullscreenElement; },
    get want() { return can && AK.S.full; },
    set(want) {
      if (!can) return;
      AK.S.full = want; AK.Settings.save();
      if (want) F.enter();
      else if (F.on) { ours = true; document.exitFullscreen().catch(() => { ours = false; }); }
      F.onChange?.(false);
    },
    going: null, // пока экран разворачивается — обещание, что вот-вот развернётся
    enter() {
      if (!can || F.on) return;
      const going = F.going = page.requestFullscreen({ navigationUI: 'hide' }).catch(() => { /* не впустил — играем как есть */ })
        .then(() => new Promise(done => { setTimeout(done, SETTLE); })).then(() => { if (F.going === going) F.going = null; });
    },
    onChange: null, // main.js: (выбросило ли из полного экрана помимо кнопки)
  };
  document.addEventListener('fullscreenchange', () => { const thrown = !F.on && !ours; ours = false; F.onChange?.(thrown); });
})(window.AK);
