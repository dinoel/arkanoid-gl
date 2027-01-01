'use strict';
// Связь с порталом Poki (https://developers.poki.com/guide/sdk-html5). Игра зовёт только AK.Poki; если SDK нет —
// он заблокирован или страница открыта не на Poki, — всё работает так же, просто без рекламы и статистики.
(function (AK) {
  // settled — init закончился или его больше не ждём, ready — закончился удачно: реклама возможна
  const INIT_MAX = 5000; // мс: с блокировщиком рекламы init может не ответить никогда
  let settled = false, ready = false, finished = false, playing = false, pill = '';
  const has = () => !!window.PokiSDK;
  function call(name, ...args) {
    try { return window.PokiSDK?.[name]?.(...args); } catch (e) { return undefined; }
  }
  // Пока SDK не готов (или так и не загрузился), рекламы не ждём: иначе игра замрёт вместе с ним
  async function ad(name, onStart, none) {
    if (!ready) return none;
    try { return await call(name, onStart); } catch (e) { return none; }
  }
  AK.Poki = {
    init() {
      if (!has()) return Promise.resolve();
      const init = Promise.resolve(call('init')).then(() => { ready = true; }, () => { /* играем без рекламы */ });
      return Promise.race([init, new Promise(done => setTimeout(done, INIT_MAX))]).then(() => {
        // Готовится SDK не сразу, а игра его не ждёт: что случилось за это время, рассказываем по порядку
        settled = true;
        if (finished) call('gameLoadingFinished');
        if (playing) call('gameplayStart');
      });
    },
    get ready() { return ready; },
    get here() { return has(); },
    loaded() {
      finished = true;
      if (settled) call('gameLoadingFinished');
    },
    // Идёт ли игра: портал узнаёт только о переменах, так что одно и то же событие дважды подряд не уйдёт
    play(on) {
      if (on === playing) return;
      playing = on;
      if (settled) call(on ? 'gameplayStart' : 'gameplayStop');
    },
    // Перерыв, в котором Poki может показать рекламу; onStart — она началась
    pause: onStart => ad('commercialBreak', onStart),
    // Реклама за награду: true — досмотрена
    reward: async onStart => (await ad('rewardedBreak', onStart, false)) === true,
    // Для статистики: measure('level', '3', 'start')
    measure(category, what, action) { call('measure', category, String(what), action); },
    // Кнопка Poki на телефоне — у левого края, y — её верх в пикселях
    pill(y) {
      if (!has() || pill === y) return;
      pill = y;
      call('movePill', 0, y);
    },
  };
})(window.AK);
