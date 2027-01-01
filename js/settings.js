'use strict';
// Настройки: громкость, графика, размер мяча, язык. Значения лежат в AK.S, отрисовка читает их каждый кадр, так что
// всё меняется на лету; выбор запоминается в браузере.
(function (AK) {
  const { clamp } = AK.U;
  const KEY = 'brick-tide.settings';
  const DEFS = [
    { id: 'music', label: 'music', def: 1, sound: true },
    { id: 'sfx', label: 'sounds', def: 1, sound: true },
  ];
  // Свет мяча на поле, ореол, шлейф и яркость — для draw.js; в панели их нет
  const S = { ballLight: 0, ballHalo: 0, ballTrail: 1, ballBright: 1 };
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { saved = {}; }
  for (const d of DEFS) {
    const v = saved[d.id];
    S[d.id] = typeof v === 'number' && isFinite(v) ? clamp(v, 0, 1) : d.def;
  }
  // Графика: свет (gi.js), разрешение — пикселей на точку экрана (main.js), сглаживание (renderer.js). При «авто»
  // main.js сам подбирает их под видеокарту
  const GRAPHICS = {
    auto: null,
    high: { gi: 'high', res: 2, aa: 1, rate: 1 },
    medium: { gi: 'medium', res: 1.5, aa: 1, rate: 2 },
    low: { gi: 'off', res: 1, aa: 0, rate: 1 },
  };
  S.musicOn = saved.musicOn !== false; // клавиша M и кнопка в паузе
  S.big = typeof saved.big === 'boolean' ? saved.big : null; // крупные мяч и кирпичи; null — как решит экран
  S.full = saved.full === true; // весь экран телефона (fullscreen.js)
  S.graphics = Object.hasOwn(GRAPHICS, saved.graphics) ? saved.graphics : 'auto';
  S.lang = typeof saved.lang === 'string' ? saved.lang : null; // null — язык игрока
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* без хранилища — до перезагрузки */ } }

  // ---- Панель ----
  const panel = document.createElement('div');
  panel.id = 'settings';
  panel.className = 'hidden';
  panel.innerHTML = '<button id="closeSettings" aria-label="Close settings">×</button><h3>SETTINGS</h3>';
  const shows = [];
  const refresh = () => { for (const f of shows) f(); };
  for (const d of DEFS) {
    const row = document.createElement('label');
    row.className = 'row';
    row.innerHTML = `<span>${d.label}</span><input type="range" min="0" max="100" step="5"><b data-live></b>`;
    const inp = row.querySelector('input');
    inp.addEventListener('input', () => { S[d.id] = inp.value / 100; save(); refresh(); AK.Settings.onSound?.(); });
    inp.addEventListener('change', () => inp.blur()); // стрелки снова двигают ракетку, а не ползунок
    shows.push(() => { inp.value = Math.round(S[d.id] * 100); row.querySelector('b').textContent = inp.value + '%'; });
    panel.append(row);
  }
  // Ряд кнопок, из которых выбирают одну: list — [значение, надпись], get — что выбрано
  function choice(label, list, get, set) {
    const row = document.createElement('div');
    row.className = 'seg';
    row.innerHTML = `<span>${label}</span>` + list.map(([v, t, own]) => `<button type="button" data-v="${v}"${own ? ' data-live' : ''}>${t}</button>`).join('');
    row.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      set(b.dataset.v); save(); refresh(); b.blur();
    });
    shows.push(() => { for (const b of row.querySelectorAll('button')) b.classList.toggle('on', b.dataset.v === get()); });
    panel.append(row);
  }
  choice('graphics', Object.keys(GRAPHICS).map(k => [k, k]), () => S.graphics, v => { S.graphics = v; AK.Settings.onQuality?.(); AK.Badges.on('graphics', null, v); });
  choice('language', Object.entries(AK.I18n.NAMES).map(([k, t]) => [k, t, true]), () => AK.I18n.lang, v => {
    const was = AK.I18n.lang;
    S.lang = v; AK.Settings.onLang?.();
    if (AK.I18n.lang !== was) AK.Badges.on('lang');
  });
  const big = document.createElement('label');
  big.className = 'chk';
  big.innerHTML = '<input type="checkbox"><span>big ball and bricks (from the next level)</span>';
  const bigBox = big.querySelector('input');
  bigBox.addEventListener('change', () => { AK.G.big = S.big = bigBox.checked; save(); bigBox.blur(); });
  shows.push(() => { bigBox.checked = !!AK.G.big; });
  panel.append(big);
  document.getElementById('wrap').append(panel);

  AK.S = S;
  AK.Settings = {
    GRAPHICS, save, refresh,
    get open() { return !panel.classList.contains('hidden'); },
    toggle(on = !this.open) { refresh(); panel.classList.toggle('hidden', !on); return on; },
    onQuality: null, // main.js: применить графику из S
    onSound: null,   // main.js: применить громкость из S
    onLang: null,    // main.js: сменить язык
  };
})(window.AK);
