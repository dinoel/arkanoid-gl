'use strict';
// Запуск: масштабирование под окно, ввод (мышь/тач/клавиатура), HUD, экраны, главный цикл.
(function (AK) {
  const { R, A, G } = AK;
  const $ = id => document.getElementById(id);
  const wrap = $('wrap'), canvas = $('gl'), overlay = $('overlay'), banner = $('banner');
  const el = { score: $('score'), level: $('level'), levelLbl: $('levelLbl'), lives: $('lives'), combo: $('combo'), powers: $('powers'), music: $('music'), fps: $('fps') };

  const params = new URLSearchParams(location.search);
  let urlSeed = parseInt(params.get('seed'), 10);
  let urlLevel = parseInt(params.get('level'), 10); // ?level=4 — начать с этого уровня (например, с босса)
  // ?puzzle=3 — начать с третьего ручного уровня (levels.js)
  if (params.has('puzzle')) urlLevel = AK.Puzzle.levelOf(parseInt(params.get('puzzle'), 10) - 1);
  let mode = /^(mine|ship)$/.test(params.get('mode')) ? 'mine' : params.get('mode') === 'puzzle' ? 'puzzle' : 'classic';
  const picker = $('puzzlePicker'), list = $('puzzleList');
  let puzzleIndex = Math.max(0, Number.isFinite(urlLevel) && urlLevel > 0 ? AK.Puzzle.handIndex(urlLevel) : 0);
  const randomSeed = () => 1 + Math.floor(Math.random() * 99999);
  // Заставка: экран конца игры (AK.UI.gameOver) ставит на её место «GAME OVER» и счёт; showTitle возвращает
  // логотип и подзаголовок — перед новой игрой и при выходе из демо в меню.
  const titleHTML = overlay.querySelector('h1').innerHTML, subText = overlay.querySelector('.sub').textContent;
  function showTitle() {
    const title = overlay.querySelector('h1');
    title.className = '';
    title.innerHTML = titleHTML;
    overlay.querySelector('.sub').textContent = subText;
    overlay.querySelector('.score')?.remove();
  }

  let bannerTimer = 0;
  const last = {};
  const fps = { on: false, n: 0, t: 0, worst: 0, upd: 0, draw: 0, gpu: 0, gi: 0 }; // счётчик кадров (F), см. meter()
  const POWER_LABELS = { expand: 'ШИРЕ', slow: 'МЕДЛЕННО', laser: 'ЛАЗЕР', fire: 'ОГОНЬ' };
  const stars = n => '★'.repeat(n) + '☆'.repeat(3 - n);
  const records = {};
  const bestKey = id => 'arkanoid-gl.' + id; // прежний рекорд «Маяка» остаётся на месте
  for (const { focus: { id } } of AK.Levels) {
    records[id] = { stars: 0, strokes: 0 };
    try {
      const saved = JSON.parse(localStorage.getItem(bestKey(id)));
      if ([1, 2, 3].includes(saved?.stars) && Number.isInteger(saved.strokes) && saved.strokes > 0) records[id] = saved;
    } catch (e) { /* без хранилища */ }
  }
  function totalStars() {
    const n = Object.values(records).reduce((s, r) => s + r.stars, 0);
    $('bestStars').textContent = `★ ${n}/${3 * AK.Levels.length}`;
  }
  totalStars();
  function recordPuzzle(r) {
    const best = records[r.id];
    if (r.stars < best.stars || (r.stars === best.stars && r.strokes >= best.strokes)) return;
    records[r.id] = { stars: r.stars, strokes: r.strokes };
    totalStars();
    try { localStorage.setItem(bestKey(r.id), JSON.stringify(records[r.id])); } catch (e) { /* только на эту сессию */ }
  }

  // Рекорд «Классики» — очки; глубину «Крушения» хранит mine.js. На телефоне они стоят в меню вместо клавиш.
  const CLASSIC_KEY = 'arkanoid-gl.classicBest';
  let classicBest = 0;
  try { classicBest = Number(localStorage.getItem(CLASSIC_KEY)) || 0; } catch (e) { /* без хранилища */ }
  function showBests() {
    const mine = AK.Mine.loadBest();
    $('bestClassic').textContent = classicBest ? '★ ' + classicBest.toLocaleString('ru-RU') : '';
    $('bestMine').textContent = mine ? '★ ' + mine + ' м' : '';
  }
  showBests();
  // true — побит
  function saveClassic(score) {
    if (score <= classicBest) return false;
    classicBest = score;
    try { localStorage.setItem(CLASSIC_KEY, String(score)); } catch (e) { /* только на эту сессию */ }
    return true;
  }

  function focusHud(f, set) {
    const stage = AK.Focus.objective(G);
    const broken = list => list.reduce((n, k) => n + !k.alive, 0) + '/' + list.length;
    const task = stage === 'keys' ? 'КЛЮЧИ' : stage === 'switch' ? 'РУБИЛЬНИК' : 'СЕРДЦА';
    set('levelLbl', task, v => { el.levelLbl.textContent = v; });
    set('level', stage === 'switch' ? '↗' : broken(f[stage]), v => { el.level.textContent = v; });
    set('aim', !!f.aim, v => wrap.classList.toggle('aiming', v));
    const crossing = !G.paused && G.state === 'play' && G.balls.some(b => b.y > 580 && b.y < 740);
    set('crossing', crossing, v => wrap.classList.toggle('pass', v));
    set('ready', f.ready, v => $('focusHint').classList.toggle('ready', v));
    const aim = f.aim;
    const flight = aim && f.timed && Number.isFinite(aim.distance)
      ? (aim.distance / G.targetSpeed()).toFixed(1).replace('.', ',') + ' с' : '';
    const hint = f.result ? '★ ' + f.win : flight ? (aim.clear ? '◎ Отпусти · ' : '◎ Преграда · ') + flight :
      aim ? '◎ Отпусти для удара' :
      f.slow > 0 ? (stage === 'switch' ? '◎ Целься в рубильник!' : '◎ Целься во взрывные!') :
      G.state === 'serve' ? '◎ Зажми, прицелься и отпусти' :
      f.ready ? '◎ Зажми, чтобы сменить курс' : '○ Отбей мяч для фокуса';
    set('hint', hint, v => { $('focusHint').textContent = v; });
    set('gem', f.result?.gem ?? !f.gem.alive, v => { $('starGem').textContent = (v ? '★' : '☆') + ' Кристалл'; $('starGem').classList.toggle('lit', v); });
    set('clean', f.clean, v => { $('starClean').textContent = (v ? '★' : '×') + ' Без потерь'; $('starClean').classList.toggle('lit', v); });
    if (f.result) set('result', f.result, recordPuzzle);
  }

  AK.UI = {
    banner(title, sub, dur) {
      $('bannerTitle').textContent = title;
      $('bannerSub').textContent = sub || '';
      banner.style.opacity = 1;
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(() => { banner.style.opacity = 0; }, (dur || 2.5) * 1000);
    },
    gameOver(score, level, record) {
      const m = G.mine, result = G.challenge && G.focus?.result;
      if (result) recordPuzzle(result);
      const best = result && records[result.id];
      const broke = !m && !G.challenge && saveClassic(score);
      const sub = m ? `КОРАБЛЬ ${m.ship + 1} · ГЛУБИНА ${Math.floor(m.depth)} М · ${record ? 'НОВЫЙ РЕКОРД' : 'РЕКОРД ' + m.best + ' М'} · СИД ${G.seed}`
        : G.challenge ? 'ПОПРОБУЙ ЕЩЁ РАЗ'
        : `УРОВЕНЬ ${level} · ${broke ? 'НОВЫЙ РЕКОРД' : 'РЕКОРД ' + classicBest.toLocaleString('ru-RU')} · СИД ${G.seed}`;
      showBests();
      playing = false;
      overAt = performance.now();
      const title = overlay.querySelector('h1');
      title.className = 'over';
      title.textContent = result ? G.focus.win.toUpperCase() : 'GAME OVER';
      if (result) title.classList.add('solved');
      overlay.querySelector('.sub').textContent = result
        ? `СЧЁТ ${score.toLocaleString('ru-RU')} · УДАРЫ ${result.strokes} · ЛУЧШАЯ ИГРА ${stars(best.stars)} / ${best.strokes}`
        : sub;
      let scoreLine = overlay.querySelector('.score');
      if (!scoreLine) {
        scoreLine = document.createElement('div');
        scoreLine.className = 'score';
        title.after(scoreLine);
      }
      scoreLine.classList.toggle('stars', !!result);
      scoreLine.textContent = result ? stars(result.stars) : score.toLocaleString('ru-RU');
      overlay.classList.remove('hidden');
      banner.style.opacity = 0;
    },
    hud(dt) {
      const set = (k, v, f) => { if (last[k] !== v) { last[k] = v; f(v); } };
      if (coarse.matches) padHint(dt, set);
      set('score', G.score, v => { el.score.textContent = v.toLocaleString('ru-RU'); });
      set('long', G.score >= 1e6, v => { $('hud').classList.toggle('long', v); });
      set('pause', playing && !G.demo, v => { $('pause').hidden = !v; });
      // в крушении: номер корабля и сколько метров до рубки (в бою — «рубка»)
      const m = G.mine, f = G.focus;
      set('picker', G.challenge, v => { $('pickLevel').hidden = !v; });
      set('focus', !!f, v => wrap.classList.toggle('lighthouse', v));
      if (f) focusHud(f, set);
      else {
        set('levelLbl', m ? 'КОРАБЛЬ ' + (m.ship + 1) : 'УРОВЕНЬ', v => { el.levelLbl.textContent = v; });
        set('level', m ? (m.phase === 'ship' ? AK.Mine.toBridge(G) + ' м' : m.phase === 'boss' ? 'рубка' : '✓') : G.level, v => { el.level.textContent = v; });
      }
      const tall = document.body.classList.contains('tall'); // строка телефона короткая
      const many = G.lives > 3 && tall;
      set('lives', many ? '◆×' + G.lives : '◆'.repeat(Math.max(0, G.lives)), v => { el.lives.textContent = v; });
      const strokes = tall ? `<span class="lbl">УДАРЫ</span><b>${f?.strokes}</b>` : `УДАРЫ ${f?.strokes}`;
      set('combo', G.combo >= 3 ? (tall ? '×' : 'КОМБО ×') + G.combo : f ? strokes : '', v => { el.combo.innerHTML = v; });
      let pw = '';
      for (const k in POWER_LABELS) if (G.pw[k] > 0) pw += `<span>${POWER_LABELS[k]} ${Math.ceil(G.pw[k])}</span>`;
      for (const f of G.fishes) if (f.left > 0) pw += `<span>РЫБКА ${Math.ceil(f.left)}</span>`;
      set('pw', pw, v => { el.powers.innerHTML = v; });
      const mi = AK.A.playing && AK.A.musicOn ? '♪ ' + AK.Music.info() : '';
      set('music', mi, v => { el.music.textContent = v; });
    },
    // Накал игры для музыки: мультимяч, комбо, бонусы и близость к концу уровня
    intensity() {
      // близость к концу уровня, а в шахте — к обвалу
      let alive = 0, total = 0;
      for (const k of G.bricks) if (!G.isFixed(k)) { total++; if (k.alive) alive++; }
      const near = G.mine ? 0.15 + 0.4 * G.mine.danger : 0.3 * (1 - alive / Math.max(1, total));
      const x = 0.2 + 0.12 * Math.min(G.balls.length - 1, 4) + Math.min(G.combo, 12) * 0.035
        + (G.pw.fire > 0 ? 0.15 : 0) + (G.pw.laser > 0 ? 0.08 : 0) + near
        + (G.boss ? 0.25 + 0.2 * G.boss.dive : 0);
      AK.Music.setIntensity(x);
    },
  };

  // ---------- Масштаб ----------
  // На экранах с масштабом рисуем до renderCap пикселей на точку (выбор в настройках, или adapt() снижает его,
  // если видеокарта не успевает)
  let renderCap = 2, renderDpr = 1, cw = 720, ch = 960;
  // Место поля на экране. На телефоне (классы на body, оформление — в index.html):
  //   tall — стоит: поле прижато к верху, счёт над ним крупно, а под ним — место для пальца (roomy — просторное,
  //     туда же уходят подписи бонусов и прицела);
  //   wide — лежит: счёт в колонке слева, палец ведёт ракетку сбоку от поля.
  const coarse = matchMedia('(pointer: coarse)');
  const HEAD = [30, 54]; // px над полем под счёт: меньше не прочесть, больше незачем
  function layout() {
    const w = window.innerWidth, h = window.innerHeight, s = Math.min(w / 720, h / 960), css = getComputedStyle(document.documentElement);
    const inset = side => parseFloat(css.getPropertyValue('--safe-' + side)) || 0; // вырез и полоска жестов
    cw = Math.floor(720 * s); ch = Math.floor(960 * s);
    const touch = coarse.matches, phone = touch && Math.min(w, h) < 560;
    const room = h - ch - inset('top') - inset('bottom'), side = (w - cw) / 2 - Math.max(inset('left'), inset('right'));
    const tall = phone && room >= 40, wide = phone && !tall && side >= 110;
    const head = tall ? Math.min(HEAD[1], Math.max(HEAD[0], room * 0.3)) : 0;
    const top = tall ? inset('top') + head : (h - ch) / 2;
    const zone = Math.floor(h - top - ch - inset('bottom')), roomy = tall && zone >= 110;
    for (const [k, on] of Object.entries({ touch, phone, tall, wide, roomy })) document.body.classList.toggle(k, on);
    G.big = AK.S.big ?? phone; // со следующего уровня
    Object.assign(wrap.style, { width: cw + 'px', height: ch + 'px', left: Math.round((w - cw) / 2) + 'px', top: Math.round(top) + 'px' });
    wrap.style.fontSize = Math.max((ch / 960) * 16, phone ? (wide ? 14 : 15) : 0) + 'px';
    wrap.style.setProperty('--head', Math.round(head) + 'px');
    wrap.style.setProperty('--side', Math.floor(side) + 'px');
    wrap.style.setProperty('--zone', zone + 'px');
  }
  function resize() {
    layout();
    renderDpr = Math.min(window.devicePixelRatio || 1, renderCap);
    R.resize(Math.max(1, Math.round(cw * renderDpr)), Math.max(1, Math.round(ch * renderDpr)));
  }

  // ---------- Качество под видеокарту ----------
  // Авто ходит по лестнице LADDER: сверху — лучшее, вниз — легче. Самое дорогое в кадре — свет (на встроенной
  // Iris Xe высокий свет каждый кадр — 11 мс из 16), поэтому сначала он считается через кадр, потом проще;
  // разрешение и сглаживание — потом, без света — для совсем слабых машин и рисования процессором.
  const LADDER = [
    { gi: 'high', rate: 1, res: 2, aa: 1 },
    { gi: 'high', rate: 2, res: 2, aa: 1 },
    { gi: 'medium', rate: 2, res: 2, aa: 1 },   // START_WEAK
    { gi: 'medium', rate: 2, res: 1.5, aa: 1 },
    { gi: 'medium', rate: 2, res: 1, aa: 1 },
    { gi: 'low', rate: 2, res: 1, aa: 1 },
    { gi: 'off', rate: 1, res: 1, aa: 1 },
    { gi: 'off', rate: 1, res: 1, aa: 0 },    // START_SW
    { gi: 'off', rate: 1, res: 0.75, aa: 0 },
    { gi: 'off', rate: 1, res: 0.5, aa: 0 },
  ];
  // С чего авто начинает на этой машине: с лучшего; на встроенной (и мобильной) видеокарте — со среднего света
  // через кадр (начинать с лучшего и снижать по ходу значит первые секунды каждой игры дёргаться) и такого
  // разрешения, чтобы точек было не больше WEAK_PX: на мониторе это пиксель на точку, а на маленьком экране
  // телефона — два, иначе картинка там мыльная; рисует процессор — без света и сглаживания: со светом там
  // пара кадров в секунду.
  const START_WEAK = 2, WEAK_RES = 4, START_SW = 7, WEAK_PX = 1e6;
  function startLevel() {
    if (R.software) return START_SW;
    if (!R.weakGpu) return 0;
    let i = START_WEAK;
    while (i < WEAK_RES && cw * ch * Math.min(window.devicePixelRatio || 1, LADDER[i].res) ** 2 > WEAK_PX) i++;
    return i;
  }
  // lvl — где стоим; ceil — ступень, на которой уже не успевали: на неё и выше авто больше не поднимается.
  // giWanted — свет не выключен клавишей L (авто его тогда не включает).
  let lvl = 0, ceil = -1, giWanted = true;
  // Как ступень выглядит на этом экране: разрешение выше плотности экрана ничего не добавляет, а без света
  // неважны его качество и частота. Соседние ступени, которые выглядят одинаково, проходим разом.
  function looks(i) {
    const q = LADDER[i], gi = R.giAvailable && giWanted && q.gi !== 'off';
    return [gi ? q.gi : 'off', gi ? q.rate : 1, Math.min(window.devicePixelRatio || 1, q.res), q.aa].join();
  }
  // Шаг по лестнице: dir 1 — легче, -1 — лучше. false — дальше некуда.
  function step(dir) {
    const now = looks(lvl);
    let i = lvl;
    do i += dir; while (i >= 0 && i < LADDER.length && looks(i) === now);
    if (i < 0 || i >= LADDER.length || (dir < 0 && i <= ceil)) return false;
    lvl = i;
    useStep();
    return true;
  }
  function useStep() {
    setQuality(LADDER[lvl]);
    if (!giWanted) R.giOn = false;
    resize(); saveAuto(); syncQuality();
  }

  // Раз в ~1,5 с (90 кадров, а если кадры долгие — сколько их наберётся за 1,5 с, но не меньше 10) проверяем,
  // успевает ли видеокарта. Частота экрана бывает любой (56, 60, 144 Гц), поэтому сравниваем с ней самой:
  // 10-й перцентиль интервалов между кадрами — это период экрана, когда кадр успевает. Есть замер видеокарты
  // (R.gpu) — смотрим на него, на 75-й перцентиль (при свете через кадр кадры чередуются: лёгкий и со светом,
  // судим по тяжёлому): дольше 80% периода — кадры то и дело опаздывают к смене кадра экрана и игра дёргается,
  // хотя средний FPS почти полный. Замера нет — по самим интервалам: медиана заметно больше периода или больше 5%
  // кадров опоздали. В обоих случаях — и если всё медленнее ~40 кадров/с — ступень вниз, и эта ступень
  // запоминается как потолок. Обратно вверх — только по замеру видеокарты: три проверки подряд (4,5 с) она
  // занята меньше 40% периода, и ступень выше — ниже потолка. Так качество не скачет: снизу вверх оно
  // поднимается, пока не упрётся, и дальше стоит. Отдельные сорванные кадры перцентиль и медиана
  // не замечают, а вот долгие кадры подряд — это и есть медленная машина, их не выбрасываем.
  // Всё это — только при «качество — авто» в настройках; иначе стоит выбранное там.
  //
  // Бывает, что кадров мало не из-за видеокарты: телефон бережёт заряд, и браузер рисует 30 кадров в секунду, что
  // бы ни было на экране. Снижать тогда качество бесполезно. Есть замер — видно, что видеокарта свободна; нет —
  // пробуем: TRIAL ступеней подряд ничего не дали, значит, это потолок браузера (capped — его период), и качество
  // возвращается туда, где было (trial).
  const TRIAL = 3, CAP_MAX = 45; // мс: реже 30 кадров браузер сам не рисует — это уже видеокарта
  let capped = 0, trial = null;
  let dts = [], gms = [], span = 0, resumed = true, roomy = 0;
  function adapt(dtMs) {
    if (!AK.S.qAuto) return;
    if (resumed) { resumed = false; return; } // первый кадр после запуска или скрытой вкладки — не в счёт
    // Кадр в секунду и реже — это не слабая машина, а браузер придержал окно (оно закрыто другими или свёрнуто,
    // а вкладка числится видимой): такие замеры выбрасываем, иначе авто выключило бы всё и запомнило это.
    // Рисование процессором даёт 2–3 кадра в секунду — его это не задевает.
    if (dtMs > 900) { dts = []; gms = []; span = 0; roomy = 0; return; }
    dts.push(dtMs); span += dtMs;
    if (R.gpu && R.gpu.frame > 0) gms.push(R.gpu.frame);
    if (dts.length < 90 && (span < 1500 || dts.length < 10)) return;
    dts.sort((a, b) => a - b);
    const p10 = dts[Math.floor(dts.length * 0.1)], med = dts[dts.length >> 1];
    if (p10 < capped * 0.8) { // заряд больше не берегут; этот замер — наполовину из прежних кадров
      capped = 0; dts = []; gms = []; span = 0;
      return;
    }
    const rare = p10 > Math.max(24, capped * 1.15);
    let slow = rare, spare = false;
    if (gms.length >= dts.length >> 1) {
      gms.sort((a, b) => a - b);
      const g75 = gms[Math.floor(gms.length * 0.75)];
      slow = g75 > p10 * (rare ? 0.5 : 0.8);
      spare = !slow && g75 < p10 * 0.4;
      trial = null;
    } else {
      slow = slow || med > p10 * 1.25 || dts.filter(d => d > p10 * 1.5).length > dts.length * 0.05;
      if (!rare || (trial && p10 < trial.p10 * 0.9)) trial = null;
      if (rare && !trial) trial = { p10, lvl, ceil, n: 0 };
      else if (trial && ++trial.n >= TRIAL && p10 < CAP_MAX) {
        capped = p10; lvl = trial.lvl; ceil = trial.ceil; trial = null; slow = false;
        useStep();
      }
    }
    dts = []; gms = []; span = 0;
    if (slow) { roomy = 0; ceil = Math.max(ceil, lvl); step(1); }
    else if (!spare) roomy = 0;
    else if (++roomy >= 3) { roomy = 0; step(-1); }
  }
  // Качество — { gi: high/medium/low/off, res: пикселей на точку, aa: 0/1, rate: свет раз в столько кадров }
  const current = () => ({ gi: R.giOn ? AK.GI.quality : 'off', res: renderCap, aa: R.aa ? 1 : 0, rate: R.giEvery });
  function setQuality(q) {
    renderCap = q.res; R.giOn = q.gi !== 'off'; R.aa = !!q.aa; R.giEvery = q.rate;
    // без света у процессора — низкое: включат клавишей L, пусть хоть как-то идёт
    if (AK.GI.ready && (R.giOn || R.software)) AK.GI.setQuality(R.giOn ? q.gi : 'low');
  }
  // Подобранное авто хранится вместе с названием видеокарты: другая видеокарта (или браузер) — подбор заново
  // (v — версия правил подбора: по старым телефон начинал с мыльной картинки, а при экономии заряда
  // скатывался до худшей).
  const AUTO_KEY = 'arkanoid-gl.auto', AUTO_V = 2;
  function saveAuto() {
    try { localStorage.setItem(AUTO_KEY, JSON.stringify({ v: AUTO_V, gpu: R.gpuName, sw: R.software, lvl, ceil })); } catch (e) { /* без хранилища */ }
  }
  function loadAuto() {
    let q = null;
    try { q = JSON.parse(localStorage.getItem(AUTO_KEY)); } catch (e) { return null; }
    if (!q || q.v !== AUTO_V || q.gpu !== R.gpuName || q.sw !== R.software) return null;
    const ok = (x, lo) => Number.isInteger(x) && x >= lo && x < LADDER.length;
    return ok(q.lvl, 0) && ok(q.ceil, -1) && q.ceil < q.lvl ? q : null;
  }
  // Качество из настроек: вручную — ставим выбранное; авто — при запуске игры то, что подобрано раньше на этой
  // машине (или стартовую ступень), и дальше следим за видеокартой. Галочку «авто» поставили заново — подбор
  // с начала, потолок забыт.
  function applyQuality(boot) {
    const S = AK.S;
    layout();
    capped = 0; trial = null;
    if (S.qAuto) {
      const saved = boot === true ? loadAuto() : null;
      lvl = saved ? saved.lvl : startLevel(); ceil = saved ? saved.ceil : -1;
      setQuality(LADDER[lvl]);
      if (!giWanted) R.giOn = false;
      if (!saved) try { localStorage.removeItem(AUTO_KEY); } catch (e) { /* без хранилища */ }
    } else setQuality({ gi: S.giQ, res: S.res, aa: S.aa, rate: S.giRate });
    dts = []; gms = []; span = 0; roomy = 0;
    resize();
    syncQuality();
  }
  // Панели настроек — что стоит на самом деле
  const syncQuality = () => { const q = current(); AK.Settings.sync(q.gi, q.res, q.aa, q.rate); };
  AK.Settings.onQuality = applyQuality;

  // ---------- Игра ----------
  let playing = false, overAt = -Infinity; // overAt — когда кончилась игра, см. tooSoon
  // m — режим: 'mine', 'puzzle' или 'classic'; без него — тот же, что в прошлый раз
  function start(m) {
    if (m) mode = m;
    showPause(false);
    showTitle();
    $('exitDemo').hidden = true;
    if (overlay.contains(document.activeElement)) document.activeElement.blur();
    showSettings(false);
    A.init();
    A.playing = true;
    const seed = Number.isFinite(urlSeed) ? urlSeed : randomSeed();
    const level = mode === 'puzzle' ? AK.Puzzle.levelOf(puzzleIndex) : Number.isFinite(urlLevel) ? urlLevel : 1;
    urlSeed = urlLevel = NaN;
    dropFingers();
    G.input.fire = false;
    G.newGame(seed, false, level, mode);
    playing = true;
    overlay.classList.add('hidden');
    A.start();
  }
  function setPaused(p) {
    if (!playing || G.demo) return;
    if (p) { cancelAim(); clearTimeout(bannerTimer); banner.style.opacity = 0; }
    else A.init(); // разбудить звук, если его усыпила свёрнутая вкладка
    G.paused = p;
    A.playing = !p;
    showPause(p);
  }
  // Меню паузы: на телефоне это единственный путь к настройкам, музыке и выходу
  const pauseMenu = $('pauseMenu');
  function showPause(on) {
    pauseMenu.classList.toggle('hidden', !on);
    // фокус на скрытой кнопке съел бы первый пробел (см. closePuzzles)
    if (!on && pauseMenu.contains(document.activeElement)) document.activeElement.blur();
  }
  function toggleMusic() {
    AK.S.musicOn = A.toggleMusic();
    AK.Settings.save();
    syncMusic();
    return A.musicOn;
  }
  const syncMusic = () => { $('musicState').textContent = A.musicOn ? 'вкл' : 'выкл'; };
  A.musicOn = AK.S.musicOn;
  syncMusic();
  const setVolume = () => A.setVolume(AK.S.music, AK.S.sfx);
  AK.Settings.onSound = setVolume;
  setVolume();
  // Из партии — в меню; рекорд, если он есть, не пропадает
  function quit() {
    if (!playing) return;
    if (G.mine) AK.Mine.saveBest(G);
    else if (!G.challenge) saveClassic(G.score);
    showBests();
    playing = A.playing = false;
    settingsPause = false;
    showPause(false);
    showTitle();
    overlay.classList.remove('hidden');
  }
  // Панель настроек (settings.js). Посреди игры ставит её на паузу без баннера — и снимает, когда закрыта.
  let settingsPause = false;
  function showSettings(on) {
    on = AK.Settings.toggle(on);
    if (on) cancelAim();
    overlay.inert = pauseMenu.inert = on;
    if (on && playing && !G.demo && !G.paused) { G.paused = true; A.playing = false; settingsPause = true; }
    else if (!on && settingsPause) { settingsPause = false; if (G.paused) setPaused(false); }
  }

  // ---------- Ввод ----------
  const keys = {};
  function toWorldX(clientX) {
    const r = canvas.getBoundingClientRect();
    return ((clientX - r.left) / r.width) * 720;
  }
  function cancelAim() {
    if (!G.focus) return;
    G.focus.aim = null;
    G.input.held = G.input.fire = false;
  }
  // Касания. Первый палец (lead) только ведёт ракетку, а отпущенный на подаче — запускает мяч. Второй — кнопка:
  // магнит, пуск; лазер стреляет, пока прижат любой. Касаться можно и мимо поля: под ним ракетка встаёт точно
  // над пальцем, а сбоку повторяет его движения (grab — сдвиг между пальцем и ракеткой).
  const SWIPE = 1.4;        // во сколько раз ракетка быстрее пальца, который ведут сбоку от поля
  const TAKE_OVER = 20;     // px: оставшийся палец-кнопка, сдвинувшись дальше, сам берётся за ракетку
  const fingers = new Map(); // палец → clientX, где он коснулся
  let lead = null, grab = null;
  function hold() {
    G.input.held = fingers.size > 0;
    G.input.steer = fingers.size === 1 && lead !== null;
  }
  // Подсказка в месте для пальца — пока не наиграл с ней PAD_T секунд; дальше её не видно никогда
  const PAD_KEY = 'arkanoid-gl.touchHint', PAD_T = 12;
  let padLeft = PAD_T;
  try { padLeft = localStorage.getItem(PAD_KEY) ? 0 : PAD_T; } catch (e) { /* без хранилища */ }
  function padHint(dt, set) {
    const on = padLeft > 0 && playing && !G.paused;
    set('pad', on, v => $('pad').classList.toggle('hidden', !v));
    if (!on) return;
    set('padTip', G.focus ? 'Прицел — на поле. Второй палец — магнит' : 'Отпусти — пуск. Второй палец — магнит', v => { $('padTip').textContent = v; });
    if (G.state !== 'play' || lead === null || (padLeft -= dt) > 0) return;
    try { localStorage.setItem(PAD_KEY, '1'); } catch (e) { /* покажем и в следующий раз */ }
  }
  function dropFingers() { fingers.clear(); lead = grab = null; hold(); }
  function steerTo(e) {
    const x = toWorldX(e.clientX);
    if (grab === null) { G.input.x = x; return; }
    G.input.x = Math.max(0, Math.min(720, grab + x * SWIPE));
    grab = G.input.x - x * SWIPE; // упёрлись в край — обратно ракетка едет сразу
  }
  function takeLead(e) {
    const x = toWorldX(e.clientX);
    lead = e.pointerId;
    grab = x < 0 || x > 720 ? G.paddle.x - x * SWIPE : null;
    steerTo(e);
  }
  function touchDown(e) {
    fingers.set(e.pointerId, e.clientX);
    if (lead === null) takeLead(e); else if (!G.focus?.aim) G.input.fire = true;
    hold();
  }
  function touchUp(e) {
    if (fingers.delete(e.pointerId) && e.pointerId === lead) {
      lead = null;
      // в головоломке подают прицелом
      if (e.type === 'pointerup' && G.state === 'serve' && !G.focus && !G.paused) G.input.fire = true;
    }
    hold();
  }
  const worldY = e => {
    const rect = canvas.getBoundingClientRect();
    return (e.clientY - rect.top) * G.H / rect.height;
  };
  window.addEventListener('pointermove', e => {
    const aim = G.focus?.aim;
    if (aim) { if (aim.control === e.pointerId) AK.Focus.point(aim, toWorldX(e.clientX), worldY(e)); }
    else if (e.pointerType !== 'touch' || !fingers.size) G.input.x = toWorldX(e.clientX);
    else if (e.pointerId === lead) steerTo(e);
    else if (lead === null && Math.abs(e.clientX - fingers.get(e.pointerId)) > TAKE_OVER) { takeLead(e); hold(); }
  });
  canvas.addEventListener('pointerdown', e => {
    if (AK.Settings.open) { showSettings(false); return; } // клик мимо панели закрывает её
    if (G.paused) { setPaused(false); return; }
    const touch = e.pointerType === 'touch';
    if (G.focus?.aim) { if (touch) touchDown(e); return; }
    // Внизу остаётся полоса для ведения ракетки пальцем, магнита и лазера.
    if (G.focus && (G.state === 'serve' || worldY(e) < 720) && AK.Focus.begin(G, e.pointerId)) {
      canvas.setPointerCapture(e.pointerId);
      AK.Focus.point(G.focus.aim, toWorldX(e.clientX), worldY(e));
      return;
    }
    if (touch) { touchDown(e); return; }
    G.input.x = toWorldX(e.clientX);
    G.input.fire = G.input.held = true;
    G.input.steer = false;
  });
  // Палец рядом с полем (под ним или сбоку) — такой же, как на поле. Прозрачные для касаний части отдают его body.
  document.body.addEventListener('pointerdown', e => {
    if (e.target !== document.body || e.pointerType !== 'touch') return;
    if (AK.Settings.open) { showSettings(false); return; }
    if (overlay.classList.contains('hidden') && !G.paused) touchDown(e);
  });
  $('wrap').addEventListener('pointerdown', e => {
    if (e.target === wrap && AK.Settings.open) showSettings(false);
  });
  window.addEventListener('pointerup', e => {
    // Усыплённый звук будим и здесь: iPhone разрешает это только отпущенному пальцу
    if (A.ctx && A.ctx.state !== 'running' && !G.paused) A.init();
    if (e.pointerType === 'touch') touchUp(e); else G.input.held = false;
    if (G.focus?.aim?.control === e.pointerId) {
      AK.Focus.point(G.focus.aim, toWorldX(e.clientX), worldY(e));
      AK.Focus.release(G);
    }
  });
  window.addEventListener('pointercancel', e => {
    if (G.focus?.aim?.control === e.pointerId) cancelAim();
    if (e.pointerType === 'touch') touchUp(e); else G.input.held = false;
  });
  window.addEventListener('blur', () => {
    if (G.focus?.aim) setPaused(true);
    for (const key in keys) keys[key] = false;
    dropFingers();
  });
  const help = $('help');
  function exitDemo() {
    $('exitDemo').hidden = true;
    showTitle();
    overlay.classList.remove('hidden');
    showSettings(false);
  }
  $('demo').addEventListener('click', () => {
    showSettings(false);
    G.newGame(randomSeed(), true, 1, mode);
    overlay.classList.add('hidden');
    $('exitDemo').hidden = false;
  });
  $('exitDemo').addEventListener('click', exitDemo);
  $('guide').addEventListener('click', () => help.showModal());
  $('closeSettings').addEventListener('click', () => showSettings(false));
  $('options').addEventListener('click', () => showSettings());
  $('goClassic').addEventListener('click', () => start('classic'));
  $('goMine').addEventListener('click', () => start('mine'));
  let pickerPause = false;
  function choosePuzzle(index) {
    puzzleIndex = index;
    pickerPause = false;
    closePuzzles();
    start('puzzle');
  }
  function openPuzzles() {
    pickerPause = playing && !G.paused;
    if (pickerPause) setPaused(true);
    const tones = { lighthouse: '#ffcf77', twins: '#57efff', locks: '#ff9c65', eclipse: '#ef93ff' };
    list.replaceChildren();
    AK.Levels.forEach(({ title, name, focus: { id } }, i) => {
      const b = document.createElement('button'), best = records[id];
      b.style.setProperty('--tone', tones[id]);
      b.innerHTML = `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><use href="#icon-${id}"/></svg>
        <b>${i + 1}. ${title}<small>${name}</small></b>
        <span class="result">${stars(best.stars)}<small>${best.strokes ? 'Удары · ' + best.strokes : ''}</small></span>`;
      b.addEventListener('click', () => choosePuzzle(i));
      list.append(b);
    });
    picker.showModal();
    list.children[puzzleIndex].focus();
  }
  function closePuzzles() {
    // При выборе цифрой Chromium может оставить фокус на уже скрытой кнопке.
    // Тогда первый пробел активирует кнопку повторно вместо прицеливания.
    if (picker.contains(document.activeElement)) document.activeElement.blur();
    picker.close();
    if (pickerPause) { pickerPause = false; setPaused(false); }
    $('pickLevel').blur();
  }
  picker.addEventListener('cancel', e => { e.preventDefault(); closePuzzles(); });
  $('closeLevels').addEventListener('click', closePuzzles);
  $('goPuzzle').addEventListener('click', openPuzzles);
  $('pickLevel').addEventListener('click', openPuzzles);
  // Игра только что кончилась, а руки ещё играют: первый миг экран со счётом ничего не принимает
  const tooSoon = () => performance.now() - overAt < 700;
  overlay.addEventListener('pointerdown', e => {
    // пальцем легко промахнуться мимо кнопки, так что там начинают только они
    if (e.target.closest('button') || e.pointerType === 'touch' || tooSoon()) return;
    start();
  });

  // ---------- Кнопки ----------
  // Пауза — по касанию, а не по click: пока другой палец ведёт ракетку, click на телефоне не приходит.
  // С клавиатуры приходит только click (detail — 0).
  $('pause').addEventListener('pointerdown', () => setPaused(!G.paused));
  $('pause').addEventListener('click', e => { if (!e.detail) setPaused(!G.paused); e.currentTarget.blur(); });
  $('resume').addEventListener('click', () => setPaused(false));
  $('musicToggle').addEventListener('click', toggleMusic);
  $('pauseOptions').addEventListener('click', () => showSettings(true));
  $('toMenu').addEventListener('click', quit);
  // Во весь экран умеют браузеры Android и компьютеров; на iPhone то же даёт значок на экране «Домой»
  const full = $('fullscreen');
  full.hidden = !document.fullscreenEnabled;
  full.addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => { /* не дали — играем так */ });
  });
  const toggleFps = () => { fps.on = AK.S.fps = !fps.on; el.fps.style.display = fps.on ? '' : 'none'; AK.Settings.save(); AK.Settings.refresh(); };
  AK.Settings.addSwitch('крупные мяч и кирпичи (со следующего уровня)', () => G.big, () => { G.big = AK.S.big = !G.big; AK.Settings.save(); });
  AK.Settings.addSwitch('вода', () => AK.Water.on, () => AK.Water.toggle());
  AK.Settings.addSwitch('притяжение кирпичей', () => G.gravity, () => G.toggleGravity());
  AK.Settings.addSwitch('счётчик кадров', () => fps.on, toggleFps);
  if (AK.S.fps) toggleFps();

  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; // это клавиши браузера: Ctrl+L — адрес, а не свет
    if (picker.open) {
      const i = Number(e.key) - 1;
      if (list.children[i]) choosePuzzle(i);
      else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
        e.preventDefault();
        const n = list.children.length, current = [...list.children].indexOf(document.activeElement);
        list.children[(current + (e.code === 'ArrowDown' ? 1 : -1) + n) % n].focus();
      }
      return;
    }
    if (help.open || (AK.Settings.open && e.code !== 'KeyO' && e.code !== 'Escape')) return;
    if (e.code === 'Escape' && !$('exitDemo').hidden && !AK.Settings.open) { exitDemo(); return; }
    if ((e.code === 'Space' || e.code === 'Enter') && e.target.closest?.('button')) return;
    keys[e.code] = true;
    // Удержание повторяет клавишу раз тридцать в секунду, а нужно оно только пробелу
    if (e.repeat && e.code !== 'Space') return;
    const menu = !overlay.classList.contains('hidden');
    if (menu && tooSoon()) return;
    switch (e.code) {
      case 'Space':
        e.preventDefault();
        if (menu) { if (!e.repeat) start('classic'); break; }
        if (G.paused || G.focus?.aim || (!e.repeat && AK.Focus.begin(G, 'Space'))) break;
        if (!e.repeat) G.input.fire = true;
        G.input.held = true;
        break;
      case 'Enter': if (menu) start(); break;
      case 'Escape': if (AK.Settings.open) { showSettings(false); break; } // fallthrough
      case 'KeyP': setPaused(!G.paused); break;
      case 'KeyO': showSettings(); break;
      case 'KeyM': {
        const on = toggleMusic();
        if (!G.paused) AK.UI.banner(on ? 'МУЗЫКА ВКЛ' : 'МУЗЫКА ВЫКЛ', '', 1.2);
        break;
      }
      case 'KeyG': {
        const on = G.toggleGravity();
        AK.UI.banner(on ? 'ГРАВИТАЦИЯ ВКЛ' : 'ГРАВИТАЦИЯ ВЫКЛ', on ? 'кирпичи притягивают мяч' : 'мяч летит по прямой', 1.4);
        break;
      }
      case 'KeyL': {
        const on = R.toggleGI();
        giWanted = R.giOn;
        syncQuality();
        if (!R.giAvailable) AK.UI.banner('СВЕТ', 'глобальное освещение не поддерживается этим браузером', 1.6);
        else AK.UI.banner(on ? 'ГЛОБАЛЬНОЕ ОСВЕЩЕНИЕ' : 'ПРОСТОЕ ОСВЕЩЕНИЕ', on ? 'мягкие тени, свет от всего, что светится' : 'как раньше', 1.4);
        break;
      }
      case 'KeyW': {
        const on = AK.Water.toggle();
        AK.UI.banner(on ? 'ВОДА ВКЛ' : 'ВОДА ВЫКЛ', on ? 'ракетка плавает; упавшие осколки поднимают воду, пойманные — убавляют' : '', 1.6);
        break;
      }
      case 'KeyF': toggleFps(); break;
      case 'KeyN': if (playing && !G.demo && !G.paused) G.skipLevel(); break;
      case 'KeyR': // на заставке — крушение (К на русской раскладке), в игре — заново
        if (menu && !AK.Settings.open) start('mine');
        else if (playing && !G.demo) { urlSeed = NaN; start(); }
        break;
    }
  });
  window.addEventListener('keyup', e => {
    keys[e.code] = false;
    if (e.code === 'Space') {
      G.input.held = false;
      if (G.focus?.aim?.control === 'Space') AK.Focus.release(G);
    }
  });
  document.addEventListener('visibilitychange', () => {
    resumed = true;
    if (document.hidden) { dropFingers(); setPaused(true); A.sleep(); }
  });
  window.addEventListener('resize', resize);
  // Телефон повернули — поле переехало из-под пальцев
  matchMedia('(orientation: portrait)').addEventListener('change', () => { dropFingers(); setPaused(true); });

  // Браузер отнял видеокарту (renderer.js): игра ждёт на паузе. Обычно он тут же возвращает её сам; если нет,
  // остаётся перезагрузить страницу.
  const err = $('err');
  let lostTimer = 0;
  R.onLost = () => {
    setPaused(true);
    document.body.classList.add('lost');
    err.textContent = 'Браузер отключил графику. Восстанавливаю…';
    err.onclick = null;
    clearTimeout(lostTimer);
    lostTimer = setTimeout(() => {
      err.textContent = 'Графика не вернулась. Нажми сюда, чтобы перезагрузить страницу.';
      err.onclick = () => location.reload();
    }, 4000);
  };
  R.onRestore = () => {
    clearTimeout(lostTimer);
    document.body.classList.remove('lost');
    applyQuality(true);
    if (!giWanted) { R.giOn = false; syncQuality(); }
  };

  // ---------- Старт ----------
  if (!R.init(canvas)) {
    layout();
    document.body.classList.add('lost');
    err.textContent = 'WebGL2 не поддерживается этим браузером.';
    overlay.classList.add('hidden');
    return;
  }
  applyQuality(true);
  G.newGame(randomSeed(), true);
  if (mode === 'puzzle') openPuzzles();

  // ---------- Счётчик кадров (F) ----------
  // Раз в полсекунды: кадров в секунду и самый долгий кадр; сколько в среднем заняли у процессора логика
  // и подготовка рисунка; сколько рисовала видеокарта (если браузер даёт это замерить), из этого — свет;
  // разрешение рисунка (пикселей на точку) и качество света
  const GI_LABELS = { high: 'высокое', medium: 'среднее', low: 'низкое' };
  function meter(dtMs, updMs, drawMs) {
    fps.n++; fps.t += dtMs; fps.worst = Math.max(fps.worst, dtMs); fps.upd += updMs; fps.draw += drawMs;
    if (R.gpu) { fps.gpu += R.gpu.frame; fps.gi += R.gpu.gi; }
    if (fps.t < 500) return;
    if (fps.on) {
      const n = fps.n, gi = R.gi ? `свет ${GI_LABELS[AK.GI.quality] || AK.GI.quality}` + (R.giEvery > 1 ? ' через кадр' : '') : 'свет выкл';
      const res = `разрешение ×${+renderDpr.toFixed(2)}`;
      el.fps.textContent = `${Math.round((n * 1000) / fps.t)} FPS · худший кадр ${Math.round(fps.worst)} мс\n` +
        `процессор: логика ${(fps.upd / n).toFixed(1)} · рисунок ${(fps.draw / n).toFixed(1)} мс\n` +
        (R.gpu ? `видеокарта ${(fps.gpu / n).toFixed(1)} мс` + (R.gi ? `, из них свет ${(fps.gi / n).toFixed(1)}` : '') + '\n'
          : R.software ? 'видеокарты нет: рисует процессор\n' : 'видеокарта: замера нет\n') +
        `${res} · ${gi}` + (R.aa ? '' : ' · без сглаживания');
    }
    fps.n = fps.t = fps.worst = fps.upd = fps.draw = fps.gpu = fps.gi = 0;
  }

  let lastT = performance.now();
  function frame(now) {
    // На заставке видна только панорама. Скрытая сцена не расходует GPU
    // и не участвует в подборе качества. Без видеокарты (R.onLost) рисовать нечем.
    if (!overlay.classList.contains('hidden') || !R.ok) {
      lastT = now;
      resumed = true;
      requestAnimationFrame(frame);
      return;
    }
    const raw = now - lastT, dt = Math.min(raw / 1000, 0.05);
    adapt(raw);
    lastT = now;
    const dir = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
    const aim = G.focus?.aim;
    if (dir && aim) {
      const speed = keys.ShiftLeft || keys.ShiftRight ? 0.36 : 1.65;
      AK.Focus.steer(aim, aim.angle + dir * speed * dt);
    } else if (dir) {
      if (Math.abs(G.input.x - G.paddle.x) > 120) G.input.x = G.paddle.x;
      G.input.x = Math.max(0, Math.min(720, G.input.x + dir * 900 * dt));
    }

    const t0 = performance.now();
    G.update(dt);
    const t1 = performance.now();
    AK.Draw.frame(G.time);
    meter(raw, t1 - t0, performance.now() - t1);
    AK.UI.hud(dt);
    if (playing) AK.UI.intensity();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})(window.AK);
