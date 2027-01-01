// Подставной SDK Poki для проверок в браузере: записывает события в window.poki.log. Реклама идёт poki.ad мс
// (0 — рекламы нет) или до poki.skip(), poki.watched — досмотрена ли реклама за награду. На телефоне рисует кнопку Poki,
// как портал.
(() => {
  const poki = window.poki = { log: [], ad: 0, watched: true };
  const log = (...a) => poki.log.push(a.join(' '));
  const wait = ms => new Promise(r => setTimeout(r, ms));
  async function show(name, onStart, result) {
    log(name);
    if (poki.ad) { onStart?.(); poki.showing = true; await Promise.race([wait(poki.ad), new Promise(r => { poki.skip = r; })]); poki.showing = false; }
    log(name + ' end');
    return result();
  }
  let pill;
  window.PokiSDK = {
    init: async () => { log('init'); },
    getLanguage: () => poki.lang || 'en',
    gameLoadingFinished: () => log('loaded'),
    gameplayStart: () => log('start'),
    gameplayStop: () => log('stop'),
    commercialBreak: onStart => show('commercial', onStart, () => {}),
    rewardedBreak: onStart => show('rewarded', onStart, () => poki.watched),
    measure: (...a) => log('measure', ...a),
    movePill(percent, px) {
      if (!pill) {
        pill = document.body.appendChild(document.createElement('div'));
        pill.id = 'pill';
        pill.style.cssText = 'position:fixed;left:0;width:62px;height:46px;border-radius:0 16px 16px 0;background:#fff;z-index:9';
      }
      pill.style.top = Math.min(percent / 100 * innerHeight + px, innerHeight / 2) + 'px';
    },
  };
})();
