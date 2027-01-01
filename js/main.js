'use strict';
// Запуск: масштабирование под окно, ввод (мышь/тач/клавиатура), HUD, экраны, реклама Poki, главный цикл.
(function (AK) {
  const { R, A, G, T } = AK, { clamp } = AK.U;
  const $ = id => document.getElementById(id);
  const wrap = $('wrap'), canvas = $('gl'), overlay = $('overlay'), banner = $('banner');
  const el = { score: $('score'), level: $('level'), levelLbl: $('levelLbl'), lives: $('lives'), combo: $('combo'), powers: $('powers') };
  const picker = $('puzzlePicker'), list = $('puzzleList');
  const START_LIVES = 3, REVIVE = 2; // жизней в начале; за рекламу после конца игры

  // Хранилище браузера; без него (частное окно) всё помнится до перезагрузки
  const PREFIX = 'brick-tide.', memory = {};
  function load(key) {
    try { return JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null'); } catch (e) { return memory[key] ?? null; }
  }
  function save(key, value) {
    memory[key] = value;
    try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch (e) { /* только на эту сессию */ }
  }

  let mode = 'classic', puzzleIndex = 0;
  let bannerTimer = 0;
  let last = {}; // что сейчас написано в HUD: переписываем только то, что изменилось
  const randomSeed = () => 1 + Math.floor(Math.random() * 99999);
  const POWER_LABELS = { expand: 'WIDE', slow: 'SLOW', laser: 'LASER', fire: 'FIRE', sticky: 'STICKY' };
  const stars = n => '★'.repeat(n) + '☆'.repeat(3 - n);

  // ---------- Что сохраняется: звёзды головоломок, рекорд и место, где игрок остановился ----------
  // Начатые глыба и шар лежат отдельно от звёзд: раньше имя было одно ('geode', 'disco'), и победа стирала собственный рекорд
  const LEFT = '-left', unfinished = (id, M) => {
    const old = load(id);
    if (M.valid(old)) { save(id + LEFT, old); save(id, null); }
    const now = load(id + LEFT);
    return M.valid(now) ? now : null;
  };
  // Жеода: глыба, какой её оставили после проигрыша (geode.js save); null — целая. И зеркальный шар «Последнего танца» (disco.js save)
  let rock = unfinished('geode', AK.Geode), globe = unfinished('disco', AK.Disco);
  const records = {};
  for (const { focus: { id } } of AK.Levels) {
    const r = load(id);
    records[id] = [1, 2, 3].includes(r?.stars) && Number.isInteger(r.strokes) && r.strokes > 0 ? r : { stars: 0, strokes: 0 };
  }
  const STARS = 3 * AK.Levels.length, starsWon = () => Object.values(records).reduce((s, r) => s + r.stars, 0);
  // Раздачи головоломок (deals.js): какая сейчас, сколько раз пройдена и сколько из них — точно, в норму бросков
  AK.Deals.load(load('deals'), id => records[id]?.stars > 0);
  save('deals', AK.Deals.list); // раздача останется той же и после перезагрузки: проигранную надо одолеть
  function recordPuzzle(r) {
    if (r.par && r.sharp == null) { r.sharp = AK.Deals.won(r.id, r.shots, r.par); save('deals', AK.Deals.list); } // победа считается один раз
    const best = records[r.id];
    if (r.stars < best.stars || (r.stars === best.stars && r.strokes >= best.strokes)) return;
    records[r.id] = { stars: r.stars, strokes: r.strokes };
    save(r.id, records[r.id]);
    AK.Badges.stars(starsWon(), STARS);
    showBests();
  }
  // Часовая башня: с какого этажа продолжить (tower.js). null — с начала
  const tower = load('tower');
  if (tower && AK.Levels.some(lv => lv.floors?.[tower.floor]) && Array.isArray(tower.gems)) AK.Tower.from = tower;
  // «Морская кавалерия»: до какого выхода дошёл (cavalry.js), 0 — ещё не начинал или уже победил
  const lastWave = AK.Cavalry.ACTS.length - 1;
  let wave = Math.min(Math.max(Math.floor(Number(load('wave'))) || 0, 0), lastWave);
  let classicBest = Number(load('classicBest')) || 0;
  // true — побит
  function saveClassic(score) {
    if (score <= classicBest) return false;
    classicBest = score;
    save('classicBest', score);
    return true;
  }
  // Ссылка ?boss=phoenix — сразу бой с этим боссом (имена — в AK.Boss.KINDS). Свой уровень игрока при этом цел
  const foe = Object.keys(AK.Boss.KINDS).find(k => k === new URLSearchParams(location.search).get('boss'));
  // ?gear=lava — сразу уровень с этой машиной: lava, press, maker, cannon (gear.js), fan (fan.js), bumper (bumper.js); ufo — с летающей тарелкой (ufo.js)
  const gear = ['lava', 'press', 'maker', 'cannon', 'fan', 'bumper', 'ufo'].find(k => k === new URLSearchParams(location.search).get('gear'));
  // ?sea=3 — сразу море с этим номером, с первого его уровня (seas.js); ?level=7 — сразу этот уровень
  const ask = (key, hi) => { const n = Number(new URLSearchParams(location.search).get(key)); return Number.isInteger(n) && n > 0 && n <= hi ? n : 0; };
  const sea = ask('sea', AK.Seas.LIST.length), jump = ask('level', 999) || (sea && AK.Seas.first(sea));
  AK.R.shine = new URLSearchParams(location.search).get('shine') !== '0'; // ?shine=0 — для сравнения: кирпичи не отражают свет, прожекторы не приподняты
  // ?floor=3 — «Часовая башня» с третьего этажа: откроет список головоломок с кнопкой «Продолжить» (сохранённый этаж цел)
  const storey = ask('floor', Math.max(...AK.Levels.map(lv => lv.floors?.length || 0)));
  if (storey) AK.Tower.from = { floor: storey - 1, gems: [] };
  // ?wave=3 — «Морская кавалерия» с третьего выхода, так же
  const act = ask('wave', lastWave + 1);
  if (act) wave = act - 1;
  // ?puzzle=geode — откроет список головоломок на этой (имена — focus.id в levels.js)
  // …и &trick=eel — первым выйдет этот сюрприз: eel, raft, ink, fry, spring, ore (geode-tricks.js)
  AK.GeodeTricks.first = AK.GeodeTricks.POOL.find(k => k === new URLSearchParams(location.search).get('trick')) || null;
  // …&guest=octo — первым в бальный зал придёт этот гость, и сразу: ghosts, beam, octo, lustre (disco-guests.js); volley — шар сразу бросает зеркала (disco-volley.js)
  AK.Disco.Guests.first = AK.Disco.Guests.ALL.find(k => k === new URLSearchParams(location.search).get('guest')) || null;
  AK.Disco.Volley.now = new URLSearchParams(location.search).get('guest') === 'volley';
  const riddle = AK.Levels.findIndex(lv => lv.focus.id === new URLSearchParams(location.search).get('puzzle'));
  // …и &deal=7 — раздача с этим номером (deals.js), &won=3 — такая, будто головоломка уже пройдена три раза
  const pack = ask('deal', 99999);
  if (riddle >= 0 && pack) AK.Deals.set(AK.Levels[riddle].focus.id, pack, ask('won', 99) || 1);
  // ?ship=ghost — «Корабли» начнутся с этого: freighter, arsenal, ironclad, hive, ghost, liner, swing (fleet.js)
  AK.Fleet.first = AK.Fleet.NAMES.find(k => k === new URLSearchParams(location.search).get('ship')) || null;
  // ?ship=hive&zone=lungs — живой корабль сразу с этой части тела: stomach, brood, lungs, heart, brain (body.js)
  const organ = AK.Body.ZONES.find(k => k === new URLSearchParams(location.search).get('zone')) || null, inside = organ && organ !== 'skin' ? { ship: 'hive', zone: organ } : null;
  // ?event=whale — уровень, где вот-вот случится это событие моря (events.js)
  const event = AK.Events.KINDS.find(k => k === new URLSearchParams(location.search).get('event'));
  if (event) AK.Events.only = event;
  // ?bonus=sticky — сразу падает этот бонус, и все остальные такие же: expand, slow, laser, fire, multi, sticky
  G.gift = ['expand', 'slow', 'laser', 'fire', 'multi', 'sticky'].find(k => k === new URLSearchParams(location.search).get('bonus')) || null;
  // ?bonus=cannon — море сразу стоит у отметки и после залпа поднимается снова (pump.js)
  AK.Pump.flood = new URLSearchParams(location.search).get('bonus') === 'cannon';
  const dowry = (new URLSearchParams(location.search).get('gifts') || '').split(',').filter(Boolean).map(s => s.split('.')).filter(([g]) => AK.Voyage.GIFTS[g]).map(([g, p]) => [g, AK.Voyage.PRICES[p] ? p : 'swift']);
  const duel = (G.gift || AK.Pump.flood) && !jump ? { seed: randomSeed(), level: 5, score: 0, lives: START_LIVES } : jump || event ? { seed: randomSeed(), level: jump || 14, score: 0, lives: START_LIVES } : foe || gear ? { seed: randomSeed(), level: foe ? AK.Boss.EVERY : 5, score: 0, lives: START_LIVES } : null;
  // ?fish=jet,puffer — эти две рыбки (shoal.js ROLES), без карточки перед уровнем
  const crew = (new URLSearchParams(location.search).get('fish') || '').split(',').filter(r => AK.Shoal.ROLES[r]).slice(0, AK.Shoal.PAIR);
  if (crew.length) AK.Shoal.only = crew;
  if (foe) AK.Boss.only = foe;
  if (gear) { AK.Ufo.soon = gear === 'ufo'; AK.Gear.only = AK.Ufo.soon ? [] : [gear]; }
  // Уровень «Классики», с которого продолжать: { seed, level, score, lives, wrecks — сбитые тарелки на дне, loot — добыча тарелки }. Записывается в начале каждого уровня.
  // Игра кончилась — уровень остаётся, а счёт и жизни начинаются заново.
  function loadRun() {
    const r = load('run'), ok = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
    return r && ok(r.seed, 1, 99999) && ok(r.level, 1, 9999) && ok(r.score, 0, 1e9) && ok(r.lives, 1, 9) ? r : null;
  }
  function saveRun(score = G.score, lives = G.lives, level = G.level) {
    if (duel) return;
    if (mode === 'classic') { save('run', { seed: G.seed, level, score, lives, wrecks: AK.Ufo.saved(G), loot: AK.Crew.saved(G), voyage: AK.Voyage.data() }); save('skill', AK.Flow.skill); }
  }
  // Насколько игрок силён (flow.js)
  if (!duel) { const s = load('skill'); AK.Flow.skill = typeof s === 'number' && Math.abs(s) <= 1 ? s : AK.Flow.guess(loadRun()?.level || 1); }
  // Рыбки: кто спасён и какие две выбраны (shoal.js). Кто дошёл до уровня раньше, чем рыбок стали спасать, получает
  // пленниц всех боссов, что уже позади
  const saveFish = () => { if (!duel) save('shoal', AK.Shoal.data()); };
  function reach(level) { if (AK.Shoal.reach(level).length) saveFish(); }
  AK.Shoal.load(load('shoal'));
  // Поход: дары моря и свой путь (voyage.js). ?gifts=thunder.swift,twins.slim — с этими дарами и ценами
  const chart = () => { const r = duel ? null : loadRun(); AK.Voyage.load(r?.voyage, r?.level, r?.seed); if (dowry.length) AK.Voyage.load({ gifts: dowry, salt: 7 }); };
  chart();
  reach(loadRun()?.level || 1);
  AK.Chart.changed = saveFish;
  // Нашивки (badges.js); за то, что сделано раньше, чем они появились, — тоже
  AK.Badges.load(load('badges'));
  AK.Badges.changed = () => save('badges', AK.Badges.data());
  AK.Badges.guest = !!duel;
  AK.Badges.past({ level: loadRun()?.level, depth: AK.Mine.loadBest(), graphics: AK.S.graphics });
  AK.Badges.stars(starsWon(), STARS, true);
  function showBests() {
    const mine = AK.Mine.loadBest(), run = loadRun(), far = run && run.level > 1;
    $('bestClassic').textContent = far ? T('Level {0}', run.level) : '';
    $('newGame').hidden = !far;
    $('fishes').textContent = `${T('Fish')} ${AK.Shoal.have.length}/${AK.Shoal.ORDER.length}`;
    $('bestMine').textContent = mine ? T('{0} m', mine) : '';
    $('bestStars').textContent = $('pickerStars').textContent = `★ ${starsWon()}/${STARS}`;
    AK.Patches.buttons();
  }

  // ---------- HUD ----------
  function focusHud(f, set) {
    const stage = AK.Focus.objective(G);
    set('levelLbl', T(stage.toUpperCase()), v => { el.levelLbl.textContent = v; });
    set('level', AK.Focus.progress(G, stage), v => { el.level.textContent = v; });
    set('aim', !!f.aim, v => wrap.classList.toggle('aiming', v));
    const crossing = !G.paused && G.state === 'play' && G.balls.some(b => b.y > 580 && b.y < 740);
    set('crossing', crossing, v => wrap.classList.toggle('pass', v));
    set('ready', f.ready, v => $('focusHint').classList.toggle('ready', v));
    const aim = f.aim;
    const flight = aim && f.timed && aim.distance < AK.Tower.reach(G) ? AK.num(+(aim.distance / G.targetSpeed()).toFixed(1)) : '';
    const hint = f.result ? '★ ' + T(f.win) : G.cav ? '◎ ' + T('Dodge red, bounce gold back') : '◎ ' + (flight ? T(aim.clear ? 'Let go · {0} s' : 'Blocked · {0} s', flight) :
      aim ? T('Let go to shoot') :
      f.slow > 0 ? T(!f.inlet ? 'Turn the ball now!' : stage === 'switch' ? 'Aim at the switch!' : 'Aim at the bombs!') :
      G.state === 'serve' ? T('Hold, aim, let go') :
      T(f.ready ? 'Hold to change course' : 'Bounce the ball to recharge'));
    set('hint', hint, v => { $('focusHint').textContent = v; });
    const { got, count } = AK.Focus.gem(G); // в башне кристаллов несколько: рядом — сколько уже
    set('gem', !!G.geode + ' ' + !!G.disco + ' ' + got + count, () => { $('starGem').textContent = (got ? '★ ' : '☆ ') + T(G.geode ? 'Pearl' : G.disco ? 'Gold mirror' : 'Crystal') + count; $('starGem').classList.toggle('lit', got); });
    set('clean', f.clean, v => { $('starClean').textContent = (v ? '★ ' : '× ') + T('No misses'); $('starClean').classList.toggle('lit', v); });
    const { par } = G.puzzle; // норма бросков у этой раздачи: пока укладываешься — золотом
    set('strokes', par ? f.shots + '/' + par : f.strokes, v => {
      $('strokes').textContent = par ? T('Aimed · {0} / {1}', ...v.split('/')) : T(G.cav ? 'Fired · {0}' : 'Shots · {0}', v);
      $('strokes').classList.toggle('lit', !!par && f.shots <= par);
    });
    if (f.result) set('result', f.result, recordPuzzle);
  }

  // Название этапа для статистики Poki
  const stage = () => (G.mine ? ['ships', 'run'] : G.challenge ? ['puzzle', AK.Levels[puzzleIndex].focus.id] : ['level', G.level]);
  const report = action => AK.Poki.measure(...stage(), action);

  AK.UI = {
    // Корабли: кто следующий (fork.js). Пока выбирают, игра стоит, а музыка играет
    fork(list, done) { cancelAim(); letGo(); G.paused = true; AK.Fork.show(list, name => { G.paused = false; done(name); }); },
    // Пока мяч летает, сообщение — мелко и под ракеткой: в середине поля оно закрывало бы мяч
    banner(title, sub, dur) {
      banner.classList.toggle('low', !G.focus && G.state === 'play' && G.balls.some(b => !b.stuck));
      $('bannerTitle').textContent = title;
      $('bannerSub').textContent = sub || '';
      banner.style.opacity = 1;
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(() => { banner.style.opacity = 0; }, (dur || 2.5) * 1000);
    },
    // Море дошло до иллюминаторов на стенах, а игрок ещё ни разу не стрелял из водомёта
    cannonTip() { this.banner(T('WATER CANNON READY!'), T(coarse.matches ? 'Double tap — a jet shoots up from the paddle' : 'Double click or ↑ — a jet shoots up from the paddle'), 3.4); },
    // Уровень «Классики» пройден: следующий — после перерыва
    levelDone() {
      if (busy || AK.Chart.open || AK.Voyage.open) return; // в кадре несколько шагов игры, а уровень кончается один раз
      report('complete');
      AK.Voyage.passed(G.level);
      saveRun(G.score, G.lives, G.level + 1); // пройденное не пропадёт, даже если карточку закрыть
      reach(G.level + 1);
      const next = () => interlude(() => { A.playing = true; G.nextLevel(); saveRun(); report('start'); });
      harbour(G.level + 1, life => { if (life) G.lives = Math.min(G.lives + 1, AK.Voyage.LIVES); saveRun(G.score, G.lives, G.level + 1); }, next, quit);
    },
    // Этаж башни пройден: с него и продолжим
    floor(from) { save('tower', from); if (from) report('floor ' + from.floor); },
    // «Морская кавалерия»: начался выход n
    wave(n) {
      if (n > wave) save('wave', Math.max(wave = n, Number(load('wave')) || 0)); // пришёл по ссылке ?wave — сохранённое не убавится
      if (n) report('wave ' + (n + 1));
    },
    // Жеода: запомнить, что от неё осталось
    geode(g) { const o = AK.Geode.save(g); if (AK.Geode.valid(o)) save('geode' + LEFT, rock = o); },
    // …и от зеркального шара
    disco(g) { const o = AK.Disco.save(g); if (AK.Disco.valid(o)) save('disco' + LEFT, globe = o); },
    // Босс побеждён — его пленница в стае
    rescued(role) {
      AK.Chart.meet(role);
      saveFish();
    },
    gameOver(score, level, record) {
      const m = G.mine, result = G.challenge && G.focus?.result;
      if (result) recordPuzzle(result);
      const best = result && records[result.id];
      report(result ? 'complete' : 'fail');
      if (m) AK.Poki.measure('ships', 'ship ' + (m.ship + 1), 'reached');
      const broke = !m && !G.challenge && saveClassic(score);
      saveRun(0, START_LIVES);
      const top = record || broke ? T('NEW RECORD!') : m ? T('BEST {0} m', m.best) : T('BEST {0}', AK.num(classicBest));
      const sub = result?.par ? T('SCORE {0} · AIMED SHOTS {1} OF {2}', AK.num(score), result.shots, result.par)
        : result ? T(G.cav ? 'SCORE {0} · FIRED {1} · BEST GAME {2} / {3}' : 'SCORE {0} · SHOTS {1} · BEST GAME {2} / {3}', AK.num(score), result.strokes, stars(best.stars), best.strokes)
        : m ? T('SHIP {0} · {1} m · {2}', m.ship + 1, Math.floor(m.depth), top)
        : G.challenge ? T('ONE MORE TRY?') : T('LEVEL {0} · {1}', level, top);
      playing = A.playing = false;
      // что случилось — и сколько оставалось
      const left = !m && !G.challenge && !G.boss && G.goal > 0;
      const why = { crush: T('A brick hit the paddle'), lance: T('A lance hit the boat'), rider: T('A rider ran into the boat') };
      $('overWhy').textContent = result ? '' : why[G.end.why] || T('The last ball fell into the sea');
      $('overLeft').textContent = left ? T('Bricks left: {0}', G.goal) : !result?.par ? '' : result.sharp ? T('Exact win! You have {0}', AK.Deals.of(result.id).sharp) : T('Fit into {0} shots for an exact win', result.par);
      overAt = performance.now();
      const next = !!result && puzzleIndex < AK.Levels.length - 1;
      $('overTitle').textContent = result ? T(G.focus.win).toUpperCase() : T('GAME OVER');
      $('overTitle').classList.toggle('solved', !!result);
      $('overScore').classList.toggle('stars', !!result);
      $('overScore').textContent = result ? stars(result.stars) : AK.num(score);
      $('overSub').textContent = sub;
      const floor = !result && G.tower && AK.Tower.from, act = !result && G.cav ? Math.max(G.cav.n, 0) : 0;
      if (G.geode) { if (result) save('geode' + LEFT, rock = null); AK.Geode.from = rock; } // та же глыба
      if (G.disco) { if (result) save('disco' + LEFT, globe = null); AK.Disco.from = globe; } // тот же шар
      const hewn = !result && (G.geode ? rock : G.disco && globe);
      if (G.cav) AK.Cavalry.from = act; // ещё раз — с того же выхода
      const part = AK.Body.from = AK.Body.saved(m); // живой корабль — с той же части тела
      if (result && G.cav) save('wave', wave = 0);
      $('againText').textContent = T(next ? 'NEXT PUZZLE' : floor || act || hewn || part ? 'CONTINUE' : 'TRY AGAIN');
      $('againLevel').textContent = floor ? T('Floor {0}', floor.floor + 1) : act ? T('Wave {0}', act + 1) : hewn ? T('Opened {0} %', Math.round(hewn.done * 100)) : part ? AK.Body.title(part.zone) : m || G.challenge ? '' : T('Level {0}', level);
      afterWin = next;
      $('fresh').hidden = !result?.par; // ту же головоломку — уже в новой раздаче
      // Вторая попытка за рекламу — раз за игру и только если реклама вообще бывает
      $('revive').hidden = revived || G.challenge || !AK.Poki.ready;
      $('overFish').hidden = mode !== 'classic' || !AK.Chart.needed();
      if (!$('revive').hidden) AK.Poki.measure('rewarded', 'revive', 'visible');
      $('reviveText').textContent = T('+{0} lives', REVIVE);
      showOverlay('over');
      spot();
      AK.Music.event(result ? 'solved' : 'over');
      banner.style.opacity = 0;
      sync();
    },
    // Как целиться с липкой ракетки
    aimTip: () => (coarse.matches ? T('Show it where to fly and let go') : T('Hold the button, aim and let go')),
    hud(dt) {
      const set = (k, v, f) => { if (last[k] !== v) { last[k] = v; f(v); } };
      coach(dt, set);
      set('score', G.score, v => { el.score.textContent = AK.num(v); });
      set('long', G.score >= (G.mine ? 1e5 : 1e6), v => { $('hud').classList.toggle('long', v); });
      set('pause', playing, v => { $('pause').hidden = !v; });
      // в крушении: номер корабля и сколько метров до рубки (в бою — «рубка»)
      const m = G.mine, f = G.focus;
      set('picker', G.challenge, v => { $('pickLevel').hidden = !v; });
      set('focus', !!f, v => wrap.classList.toggle('lighthouse', v));
      if (f) focusHud(f, set);
      else {
        set('levelLbl', m ? T('SHIP') + ' ' + (m.ship + 1) : T('LEVEL'), v => { el.levelLbl.textContent = v; });
        set('level', m ? (m.phase === 'ship' ? T('{0} m', AK.Mine.toBridge(G)) : m.phase === 'boss' ? T('bridge') : '✓') : G.level, v => { el.level.textContent = v; });
      }
      const tall = document.body.classList.contains('tall'); // строка телефона короткая
      const many = tall && (G.lives > 3 || document.body.classList.contains('pill'));
      set('lives', many ? '◆×' + G.lives : '◆'.repeat(Math.max(0, G.lives)), v => { el.lives.textContent = v; });
      const norm = f && G.puzzle.par, shots = T(G.cav ? 'FIRED' : norm ? 'AIMED' : 'SHOTS'), fired = norm ? f.shots + '/' + norm : f?.strokes;
      const strokes = tall ? `<span class="lbl">${shots}</span><b>${fired}</b>` : `${shots} ${fired}`;
      set('combo', G.combo >= 3 ? (tall ? '×' : T('COMBO ×')) + G.combo : f ? strokes : '', v => { el.combo.innerHTML = v; });
      let pw = '';
      for (const k in POWER_LABELS) if (G.pw[k] > 0) pw += `<span>${T(POWER_LABELS[k])} ${Math.ceil(G.pw[k])}</span>`;
      const heat = G.balls.reduce((m, b) => Math.max(m, b.heat || 0), 0); // огонь «Классики» — в кирпичах, а не в секундах
      if (heat > 0) pw += `<span>${T('FIRE')} ×${heat}</span>`;
      for (const f of G.fishes) if (f.left > 0) pw += `<span>${AK.Pals.title(f)} ${Math.ceil(f.left)}</span>`;
      set('pw', pw, v => { el.powers.innerHTML = v; });
    },
    // Накал игры для музыки: мультимяч, комбо, бонусы и близость к концу уровня
    intensity() {
      // близость к концу уровня, а в шахте — к обвалу
      let alive = 0, total = 0;
      for (const k of G.bricks) if (!G.isFixed(k)) { total++; if (k.alive) alive++; }
      const near = G.mine ? 0.15 + 0.4 * G.mine.danger : 0.3 * (1 - alive / Math.max(1, total));
      const x = 0.2 + 0.12 * Math.min(G.balls.length - 1, 4) + Math.min(G.combo, 12) * 0.035
        + (G.balls.some(G.lit) ? 0.15 : 0) + (G.pw.laser > 0 ? 0.08 : 0) + near
        + (G.boss ? 0.25 + 0.2 * G.boss.dive : 0);
      AK.Music.setIntensity(x);
      if (G.boss) AK.Music.rage(G.boss.mad);
    },
  };

  // ---------- Масштаб ----------
  // На экранах с масштабом рисуем до renderCap пикселей на точку (её снижает adapt(), если видеокарта не успевает)
  let renderCap = 2, renderDpr = 1, cw = 720, ch = 960, full = 960; // cw × ch — поле, full — высота холста
  // Место поля на экране (классы на body, оформление — в index.html):
  //   tall — телефон или планшет стоит: холст занимает весь экран, сверху небо со счётом, под полем — глубина с морским
  //     дном (deep.js), она же место для пальца (roomy — туда же уходят подписи бонусов и прицела, snug — помещаются
  //     впритык);
  //   wide — экран шире поля (телефон лежит, окно на компьютере): счёт в колонке слева, бонусы справа;
  //   phone — экран маленький, хоть телефон, хоть окошко на странице: надписи и сама игра крупнее;
  //   pill — у левого края стоит кнопка Poki, счёт её обходит.
  const coarse = matchMedia('(pointer: coarse)');
  const BAR = 46;        // px: строка счёта на стоящем телефоне — ниже не прочесть и не попасть пальцем, выше незачем
  const SIDE = 110;      // px сбоку от поля: в такую колонку счёт уже помещается
  const PILL_H = 46;     // высота кнопки Poki
  function layout() {
    const w = window.innerWidth, h = window.innerHeight, s = Math.min(w / 720, h / 960), css = getComputedStyle(document.documentElement);
    const inset = side => parseFloat(css.getPropertyValue('--safe-' + side)) || 0; // вырез и полоска жестов
    cw = Math.floor(720 * s); ch = Math.floor(960 * s);
    const touch = coarse.matches, phone = Math.min(w, h) < (touch ? 560 : 600);
    const room = h - ch - inset('top') - inset('bottom'), side = (w - cw) / 2 - Math.max(inset('left'), inset('right'));
    const tall = touch && room >= 40, wide = !tall && side >= SIDE;
    const head = tall ? Math.round(Math.max(BAR - ch * 0.05833, 10, room * 0.07)) : 0;
    const top = Math.round(tall ? inset('top') + head : (h - ch) / 2);
    full = tall ? h : ch;
    // сколько неба над полем и воды под ним видно, px поля
    const k = 720 / cw;
    R.field(tall ? -top * k : 0, tall ? (h - top) * k : 960);
    AK.Deep.set(tall ? (h - top) * k - 960 : 0);
    const zone = Math.floor(h - top - ch - inset('bottom')), roomy = tall && zone >= 66, snug = roomy && zone < 130;
    const pill = touch && AK.Poki.here;
    for (const [k, on] of Object.entries({ touch, phone, tall, wide, roomy, snug, pill })) document.body.classList.toggle(k, on);
    // счёт стоит в одной строке с кнопкой Poki; в колонке — под ней
    if (pill) AK.Poki.pill(wide ? 8 : Math.max(0, Math.round(tall ? inset('top') + (head + ch * 0.05833 - PILL_H) / 2 : top + (ch * 0.05833 - PILL_H) / 2)));
    G.big = AK.S.big ?? phone; // со следующего уровня
    Object.assign(wrap.style, { width: cw + 'px', height: ch + 'px', left: Math.round((w - cw) / 2) + 'px', top: top + 'px' });
    Object.assign(canvas.style, { top: (tall ? -top : 0) + 'px', height: full + 'px' });
    wrap.style.fontSize = Math.max((ch / 960) * 16, phone ? (wide ? (touch ? 14 : 12) : 15) : 0) + 'px';
    wrap.style.setProperty('--head', Math.round(head) + 'px');
    wrap.style.setProperty('--side', Math.floor(side) + 'px');
    wrap.style.setProperty('--zone', zone + 'px');
  }
  function resize() {
    layout();
    renderDpr = Math.min(window.devicePixelRatio || 1, renderCap);
    R.resize(Math.max(1, Math.round(cw * renderDpr)), Math.max(1, Math.round(full * renderDpr)));
    spot();
  }

  // ---------- Качество под видеокарту ----------
  // Авто ходит по лестнице: сверху — лучшее, вниз — легче. Самое дорогое в кадре — свет (на встроенной
  // Iris Xe высокий свет каждый кадр — 11 мс из 16), поэтому сначала он считается через кадр, потом проще;
  // разрешение и сглаживание — потом, без света — для совсем слабых машин и рисования процессором.
  // Разрешение убывает мелкими шагами: на плотном экране ноутбука 2 от 1,5 на глаз не отличить, а точек вдвое меньше.
  const FINE = [1.75, 1.5, 1.25, 1], own = (gi, sizes) => sizes.map(res => ({ gi, rate: 2, res, aa: 1 }));
  const LADDER = [
    { gi: 'high', rate: 1, res: 2, aa: 1 },
    { gi: 'high', rate: 2, res: 2, aa: 1 },
    ...own('medium', [2, ...FINE]),           // START_WEAK…WEAK_RES
    { gi: 'low', rate: 2, res: 1, aa: 1 },
    { gi: 'off', rate: 1, res: 1, aa: 1 },
    { gi: 'off', rate: 1, res: 1, aa: 0 },    // START_SW
    { gi: 'off', rate: 1, res: 0.75, aa: 0 },
    { gi: 'off', rate: 1, res: 0.5, aa: 0 },
  ];
  // Качество, выбранное вручную, — тоже лестница, только короткая: выбранное — это сколько самое большее. Если
  // видеокарта говорит, сколько рисует кадр, и не успевает, сбавляем чёткость, а свет остаётся; не говорит — стоит
  // выбранное. Раньше оно стояло всегда, и на ноутбуке с экраном ×2 «высокое» шло рывками: 19 мс на кадр вместо 16
  const LADDERS = { auto: LADDER };
  for (const [k, q] of Object.entries(AK.Settings.GRAPHICS)) {
    if (!q) continue;
    const less = FINE.filter(res => res < q.res);
    LADDERS[k] = q.gi === 'off' ? [q]
      : q.gi === 'high' ? [q, { ...q, rate: 2 }, ...own('high', less.filter(res => res >= 1.5)), ...own('medium', FINE.slice(1))] : [q, ...own(q.gi, less)];
  }
  let rungs = LADDER; // лестница выбранной графики
  // На встроенной и мобильной видеокарте свет всегда считается в два приёма, через кадр
  const rung = i => (R.weakGpu && rungs[i].gi !== 'off' ? { ...rungs[i], rate: 2 } : rungs[i]);
  const dense = q => Math.min(window.devicePixelRatio || 1, q.res);
  // С чего начинать на этой машине. Авто: с лучшего; на встроенной (и мобильной) видеокарте — со среднего света
  // через кадр (начинать с лучшего и снижать по ходу значит первые секунды каждой игры дёргаться) и такого
  // разрешения, чтобы точек было не больше WEAK_PX: на мониторе это пиксель на точку, а на маленьком экране
  // телефона — два, иначе картинка там мыльная; рисует процессор — без света и сглаживания: со светом там
  // пара кадров в секунду. Выбрано вручную — с выбранного, а на встроенной видеокарте, которую можно замерить, — не
  // больше OWN_PX точек: есть запас — чёткость сама поднимется.
  const START_WEAK = 2, WEAK_RES = START_WEAK + FINE.length, START_SW = WEAK_RES + 3, WEAK_PX = 1e6, OWN_PX = 1.5e6;
  function startLevel() {
    const auto = rungs === LADDER;
    if (auto && R.software) return START_SW;
    if (!R.weakGpu || !(auto || R.gpu)) return 0;
    const last = auto ? WEAK_RES : rungs.length - 1;
    let i = auto ? START_WEAK : 0;
    while (i < last && rungs[i + 1].gi === rungs[i].gi && cw * ch * dense(rungs[i]) ** 2 > (auto ? WEAK_PX : OWN_PX)) i++;
    return i;
  }
  // lvl — где стоим; ceil — ступень, на которой уже не успевали: на неё и выше больше не поднимаемся. У каждого вида
  // уровней они свои (known): босс и бальный зал тяжелее кирпичей, и качество остальной игры от них не страдает.
  let lvl = 0, ceil = -1, kind = 'field', known = {};
  const kindNow = () => (G.focus ? G.focus.id : G.boss ? 'boss' : G.mine ? 'mine' : 'field');
  function turn(now) {
    kind = now;
    const q = known[kind], was = looks(lvl);
    lvl = (q || known.field)?.lvl ?? startLevel();
    ceil = q ? q.ceil : -1;
    dts = []; gms = []; span = 0; roomy = 0; trial = null;
    if (looks(lvl) !== was) useStep();
  }
  // Живой фон в игре — первое, чем жертвуем, раньше чёткости и света; только лишнюю чёткость плотного экрана (SHARP и
  // больше точек на точку) отдаём ещё раньше. До следующего запуска.
  const SHARP = 1.3;
  let alive = true;
  // На маленьком экране высокий свет от среднего не отличить (клетка света там и так мельче, чем видит глаз), а кадр с
  // ним на шестую часть дороже
  const light = q => (q.gi === 'high' && coarse.matches && Math.min(innerWidth, innerHeight) < 560 ? 'medium' : q.gi);
  // Как ступень выглядит на этом экране: разрешение выше плотности экрана ничего не добавляет, а без света
  // неважны его качество и частота. Соседние ступени, которые выглядят одинаково, проходим разом.
  function looks(i) {
    const q = rung(i), gi = R.giAvailable && q.gi !== 'off';
    return [gi ? light(q) : 'off', gi ? q.rate : 1, dense(q), q.aa].join();
  }
  // Следующая ступень, которая выглядит иначе: dir 1 — легче, -1 — лучше. -1 — дальше некуда.
  function beyond(i, dir) {
    const now = looks(i);
    do i += dir; while (i >= 0 && i < rungs.length && looks(i) === now);
    return i < 0 || i >= rungs.length || (dir < 0 && i <= ceil) ? -1 : i;
  }
  // Сколько видеокарта будет рисовать кадр на ступени i, если сейчас рисует ms: прикидка по числу точек, свету и сглаживанию
  const LOAD = { high: 1.25, medium: 1, low: 0.85, off: 0.75 };
  const weight = q => dense(q) ** 2 * LOAD[light(q)] * (q.gi !== 'off' && q.rate === 1 ? 1.3 : 1) * (q.aa ? 1 : 0.8);
  const guess = (i, ms) => ms * weight(rung(i)) / weight(rung(lvl));
  function useStep() {
    known[kind] = { lvl, ceil };
    setQuality(rung(lvl));
    resize(); saveAuto();
  }
  // Есть ли ещё лишняя чёткость: ступень ниже — тот же свет, только точек меньше
  function surplus() {
    const i = beyond(lvl, 1);
    return i >= 0 && dense(rung(lvl)) > SHARP && rung(i).gi === rung(lvl).gi;
  }
  // Вниз — сразу настолько, чтобы хватило: без замера (ms) на ступень
  function lower(ms, goal) {
    let i = beyond(lvl, 1);
    if (i < 0) return;
    for (let k = i; ms && k >= 0 && guess(i, ms) > goal; k = beyond(i, 1)) i = k;
    ceil = Math.max(ceil, lvl); lvl = i;
    useStep();
  }

  // Раз в ~1,5 с (90 кадров, а если кадры долгие — сколько их наберётся за 1,5 с, но не меньше 10) проверяем,
  // успевает ли видеокарта. Частота экрана бывает любой (56, 60, 144 Гц), поэтому сравниваем с ней самой:
  // 10-й перцентиль интервалов между кадрами — это период экрана, когда кадр успевает. Есть замер видеокарты
  // (R.gpu) — смотрим на него, на 75-й перцентиль (при свете через кадр кадры чередуются: лёгкий и со светом,
  // судим по тяжёлому): дольше 80% периода — кадры то и дело опаздывают к смене кадра экрана и игра дёргается,
  // хотя средний FPS почти полный. Замера нет — по самим интервалам: медиана заметно больше периода или больше 5%
  // кадров опоздали. В обоих случаях — и если всё медленнее ~40 кадров/с — ступень вниз, и эта ступень
  // запоминается как потолок до конца игры. Известно, на сколько не успела, — сходим сразу на столько ступеней, чтобы
  // хватило с запасом (GOAL): ноутбук, нагревшись, рисует тот же кадр в полтора раза дольше. Обратно вверх — только по
  // замеру видеокарты: три проверки подряд (4,5 с) и на ступени выше кадр тоже поместился бы, а она ниже потолка; и
  // лучше, пока мяч на ракетке: смена чёткости — сама по себе сорванный кадр. Так качество не скачет: снизу вверх оно
  // поднимается, пока не упрётся, и дальше стоит. Отдельные сорванные кадры перцентиль и медиана
  // не замечают, а вот долгие кадры подряд — это и есть медленная машина, их не выбрасываем.
  // Без замера всё это — только при графике «авто» в настройках; иначе стоит выбранное там, и уступить может лишь живой фон.
  //
  // Раньше качества уступает частота. На экране в 120 Гц на кадр всего 8 мс: телефон то успевает, то нет, кадры идут
  // через 1, 3, 1, 3 обновления экрана — это и видно как рывки, — греется и сбавляет ход. Поэтому, если кадры UNEVEN
  // проверок подряд ложатся неровно, дальше рисуем через обновление: ровные 60 в секунду вместо рваных 90 и вдвое
  // меньше работы. pace — сколько мс от кадра до кадра, 0 — в каждом обновлении экрана; помнится, как и автокачество.
  // Неровность — это доля кадров заметно дольше предыдущего (JUMPS): экран, который сам переходит со 120 Гц на 60,
  // когда палец не двигается, за неё не считается.
  const FAST = 9.5, UNEVEN = 3, JUMPS = 0.1;
  let pace = 0, uneven = 0;
  function setPace(ms) { pace = R.pace = ms; uneven = 0; save('pace', ms ? { gpu: R.gpuName, ms } : null); }
  function loadPace() { const q = load('pace'); return q && q.gpu === R.gpuName && q.ms > 5 && q.ms < 20 ? q.ms : 0; }
  // Не рано ли рисовать: до нужного времени ближе следующее обновление экрана, а не это (tick — мс между ними)
  const early = (since, tick) => pace > 0 && since < pace - tick / 2 - 0.5;

  // Бывает, что кадров мало не из-за видеокарты: телефон бережёт заряд, и браузер рисует 30 кадров в секунду, что
  // бы ни было на экране. Снижать тогда качество бесполезно. Есть замер — видно, что видеокарта свободна; нет —
  // пробуем: TRIAL ступеней подряд ничего не дали, значит, это потолок браузера (capped — его период), и качество
  // возвращается туда, где было (trial).
  const GOAL = 0.7, PERIOD = 17.5; // мс: реже 57 кадров в секунду нам мало, даже если экран сейчас идёт реже
  const TRIAL = 3, CAP_MAX = 45; // мс: реже 30 кадров браузер сам не рисует — это уже видеокарта
  let capped = 0, trial = null;
  let dts = [], gms = [], span = 0, resumed = true, roomy = 0;
  function adapt(dtMs) {
    if (resumed) { resumed = false; return; } // первый кадр после запуска или скрытой вкладки — не в счёт
    // Кадр в секунду и реже — это не слабая машина, а браузер придержал окно (оно закрыто другими или свёрнуто,
    // а вкладка числится видимой): такие замеры выбрасываем, иначе авто выключило бы всё и запомнило это.
    // Рисование процессором даёт 2–3 кадра в секунду — его это не задевает.
    if (dtMs > 900) { dts = []; gms = []; span = 0; roomy = 0; return; }
    dts.push(dtMs); span += dtMs;
    if (R.gpu && R.gpu.frame > 0) gms.push(R.gpu.frame);
    if (dts.length < 90 && (span < 1500 || dts.length < 10)) return;
    const row = dts.slice();
    dts.sort((a, b) => a - b);
    const p10 = dts[Math.floor(dts.length * 0.1)], med = dts[dts.length >> 1];
    const rough = row.filter((d, i) => i && d > row[i - 1] + p10 * 0.4).length > row.length * JUMPS;
    uneven = rough ? uneven + 1 : 0;
    const fast = p10 < FAST;
    if (uneven >= UNEVEN && fast) {
      setPace(p10 * 2);
      dts = []; gms = []; span = 0;
      return;
    }
    const timed = gms.length >= dts.length >> 1;
    if (!timed && AK.S.graphics !== 'auto') {
      if (uneven >= UNEVEN && R.weakGpu) R.skyEvery = 0; // не помогло — встаёт живой фон
      dts = []; gms = []; span = 0;
      return;
    }
    if (p10 < capped * 0.8) { // заряд больше не берегут; этот замер — наполовину из прежних кадров
      capped = 0; dts = []; gms = []; span = 0;
      return;
    }
    const rare = p10 > Math.max(24, capped * 1.15);
    let slow = rare, spare = false, g75 = 0;
    const goal = GOAL * Math.min(p10, PERIOD), up = beyond(lvl, -1);
    if (timed) {
      gms.sort((a, b) => a - b);
      g75 = gms[Math.floor(gms.length * 0.75)];
      slow = g75 > p10 * (rare ? 0.5 : 0.8);
      if (slow && fast) { setPace(p10 * 2); slow = false; } // видеокарта занята почти всё время
      spare = !slow && up >= 0 && guess(up, g75) < goal * 0.95;
      trial = null;
    } else {
      slow = slow || (!fast && (med > p10 * 1.25 || dts.filter(d => d > p10 * 1.5).length > dts.length * 0.05));
      if (!rare || (trial && p10 < trial.p10 * 0.9)) trial = null;
      if (rare && !trial) trial = { p10, lvl, ceil, alive, n: 0 };
      else if (trial && ++trial.n >= TRIAL && p10 < CAP_MAX) {
        capped = p10; lvl = trial.lvl; ceil = trial.ceil; alive = trial.alive; trial = null; slow = false;
        useStep();
      }
    }
    dts = []; gms = []; span = 0;
    if (slow && R.skyEvery && !(timed && surplus())) { roomy = 0; alive = false; setQuality(rung(lvl)); }
    else if (slow) { roomy = 0; lower(g75, goal); }
    else if (!spare) roomy = 0;
    else if (++roomy >= 3 && (G.state !== 'play' || roomy > 12)) { roomy = 0; lvl = up; useStep(); }
  }
  // Качество — { gi: high/medium/low/off, res: пикселей на точку, aa: 0/1, rate: свет раз в столько кадров }
  function setQuality(q) {
    // Живой фон за полем: на слабой видеокарте реже, а где не хватает и на свет — картина стоит
    R.skyEvery = !alive || q.gi === 'off' ? 0 : R.weakGpu ? 3 : 2;
    renderCap = q.res; R.giOn = q.gi !== 'off'; R.aa = !!q.aa; R.giEvery = q.rate;
    if (AK.GI.ready && R.giOn) AK.GI.setQuality(light(q));
  }
  // Подобранное авто хранится вместе с названием видеокарты: другая видеокарта (или браузер) — подбор заново
  // (v — версия правил подбора).
  // Хранятся ступени, а потолок — нет: в другой раз ноутбук может быть холоднее или у розетки, и если замер покажет
  // запас, качество поднимется снова. Раньше одна неудачная минута оставляла компьютер без света навсегда.
  const AUTO_V = 4;
  function saveAuto() {
    save('auto', { v: AUTO_V, gpu: R.gpuName, sw: R.software, for: AK.S.graphics, lvl: Object.fromEntries(Object.entries(known).map(([k, q]) => [k, q.lvl])) });
  }
  function loadAuto() {
    const q = load('auto'), out = {};
    if (!q || q.v !== AUTO_V || q.gpu !== R.gpuName || q.sw !== R.software || q.for !== AK.S.graphics || !q.lvl) return out;
    for (const [k, i] of Object.entries(q.lvl)) if (Number.isInteger(i) && i >= 0 && i < rungs.length) out[k] = { lvl: i, ceil: -1 };
    return out;
  }
  // Графика из настроек: при запуске игры — то, что подобрано раньше на этой машине (или стартовая ступень), и дальше
  // следим за видеокартой. Выбрали заново — подбор с начала.
  function applyQuality(boot) {
    rungs = LADDERS[AK.S.graphics];
    layout();
    capped = 0; trial = null; alive = true;
    if (boot === true) pace = R.pace = loadPace(); else setPace(0);
    known = boot === true ? loadAuto() : {};
    kind = kindNow();
    lvl = (known[kind] || known.field)?.lvl ?? startLevel(); ceil = -1;
    known[kind] = { lvl, ceil };
    setQuality(rung(lvl));
    dts = []; gms = []; span = 0; roomy = 0;
    resize();
  }
  AK.Settings.onQuality = applyQuality;

  // ---------- Игра ----------
  let playing = false, overAt = -Infinity; // overAt — когда кончилась игра, см. tooSoon
  let touched = false;   // игрок что-то нажал: до этого игра только ждёт его, и для Poki она не началась
  let busy = false;      // перерыв на рекламу: игра стоит и ничего не принимает
  let revived = false;   // вторую попытку за рекламу в этой игре уже брали
  let afterWin = false;  // после решённой головоломки главная кнопка ведёт к следующей
  // Идёт ли игра на самом деле. Зовётся после каждой перемены и каждый кадр; повторы отсеет AK.Poki.
  const sync = () => {
    // музыка меню; в настройках посреди игры — тоже музыка: иначе не понять, как стоит ползунок
    A.menuMusic = !busy && (!playing || !!AK.Settings.open);
    AK.Poki.play(playing && touched && !busy && !G.paused && (G.state === 'serve' || G.state === 'play'));
  };

  // Перерыв, после которого игрок возвращается в игру: Poki может показать рекламу (чаще всего её нет, и перерыва
  // не видно). На это время звук молчит, а нажатия не доходят до игры (см. «Ввод»).
  function interlude(then, ad = AK.Poki.pause) {
    if (busy) return;
    busy = true;
    A.playing = false;
    letGo();
    document.body.classList.add('busy');
    sync();
    ad(() => A.sleep()).then(ok => {
      busy = false;
      document.body.classList.remove('busy');
      A.init();
      then(ok);
      if (document.hidden) setPaused(true);
      sync();
    });
  }
  // Тема меню; музыка уровня, на котором игрока ждёт «Продолжить», загружается заодно
  function menuTune() {
    const s = AK.Seas.at((duel || loadRun())?.level || 1);
    A.scene('menu', { next: (s.stage === AK.Seas.STAGES ? 'boss' : 'sea') + s.sea });
  }
  // Конец игры: слой поверх поля прозрачнее там, где упал мяч, а надписи — над этим местом (index.html)
  function spot() {
    if (!G.end || overlay.dataset.screen !== 'over') return;
    const f = wrap.getBoundingClientRect(), [x, y] = AK.End.at(G), s = overlay.style;
    const top = f.top + (y / 960) * f.height, below = window.innerHeight - top;
    s.setProperty('--x', f.left + (x / 720) * f.width + 'px'); s.setProperty('--y', top + 'px'); s.setProperty('--b', below + 'px');
    overlay.classList.toggle('fell', G.end.why !== 'win');
    const foot = $('overFoot');
    overlay.classList.toggle('split', below > foot.offsetHeight + 5.5 * parseFloat(getComputedStyle(foot).fontSize));
  }
  function showOverlay(screen) {
    overlay.dataset.screen = screen; // 'menu' — меню, 'over' — конец игры, 'load' — загрузка
    overlay.classList.remove('hidden');
    if (screen === 'menu') menuTune();
    showBests();
  }
  // Сама игра. m — режим: 'classic', 'mine' или 'puzzle'; run — уровень «Классики», с которого продолжить
  function begin(m, run) {
    mode = m;
    const level = mode === 'puzzle' ? AK.Puzzle.levelOf(puzzleIndex) : run?.level || 1;
    letGo();
    G.newGame(run?.seed || randomSeed(), false, level, mode);
    if (run) { G.score = run.score; G.lives = run.lives; AK.Ufo.restore(G, run.wrecks); AK.Crew.restore(G, run.loot); }
    playing = A.playing = true;
    revived = false;
    showPause(false);
    overlay.classList.add('hidden');
    saveRun();
    report('start');
  }
  // Перед уровнем: сперва дары моря, если оно их должно (took — выбрал; true — жизнь), потом карточка с рыбками, если выбирать
  // есть из чего. then — играть, menu — «В меню»
  function harbour(level, took, then, menu, card = true) {
    const fish = () => { if (card && AK.Chart.needed()) AK.Chart.show(level, () => { A.init(); then(); }, menu); else { A.init(); then(); } };
    if (AK.Voyage.due === level) AK.Voyage.show(life => { took(life); fish(); }, menu); else fish();
  }
  // Начать по кнопке. Звук будим сразу: iPhone разрешает это только в ответ на нажатие
  // card — сперва карточка с рыбками, если выбирать есть из чего
  function start(m, run = m === 'classic' ? duel || loadRun() : null, card = m === 'classic') {
    if (overlay.contains(document.activeElement)) document.activeElement.blur();
    showSettings(false);
    A.init();
    const go = () => interlude(() => { begin(m, run); A.start(); });
    if (m !== 'classic') { go(); return; }
    if (!duel) { if (run) chart(); else { AK.Voyage.fresh(); run = { seed: randomSeed(), level: 1, score: 0, lives: START_LIVES }; } }
    reach(run.level);
    // раздумал — в силе прежний поход
    harbour(run.level, life => { if (life) run.lives = Math.min(run.lives + 1, AK.Voyage.LIVES); }, go, chart, card);
  }
  // Главная кнопка после конца игры: тот же уровень, та же головоломка или следующая
  function again(same) {
    if (afterWin && !same) puzzleIndex++;
    start(mode, undefined, false); // ещё раз — сразу, без карточки: рыбок меняют кнопкой рядом
  }
  function revive() {
    AK.Poki.measure('rewarded', 'revive', 'interact');
    A.init();
    interlude(ok => {
      $('revive').hidden = true; // нет рекламы — нет и второй попытки
      if (!ok) return;
      revived = true;
      G.revive(REVIVE);
      playing = A.playing = true;
      overlay.classList.add('hidden');
      AK.UI.banner(T('+{0} LIVES', REVIVE), T('Keep going!'), 2);
    }, AK.Poki.reward);
  }
  function setPaused(p) {
    if (!playing || busy || p === G.paused || AK.Chart.open || AK.Voyage.open || AK.Fork.open) return;
    if (p) {
      cancelAim(); clearTimeout(bannerTimer); banner.style.opacity = 0;
      G.paused = true;
      A.playing = false;
      showPause(true);
      sync();
    } else {
      A.init(); // разбудить звук, если его усыпила свёрнутая вкладка
      interlude(() => { G.paused = false; A.playing = true; showPause(false); });
    }
  }
  // Меню паузы: на телефоне это единственный путь к настройкам, музыке и выходу
  const pauseMenu = $('pauseMenu');
  function showPause(on) {
    if (on) AK.Voyage.list($('pauseGifts'));
    if (!G.sea) $('pauseGifts').hidden = true;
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
  const syncMusic = () => { $('musicState').textContent = T(A.musicOn ? 'on' : 'off'); };
  A.musicOn = AK.S.musicOn;
  const setVolume = () => A.setVolume(AK.S.music, AK.S.sfx);
  AK.Settings.onSound = setVolume;
  setVolume();
  // Из партии — в меню; рекорд, если он есть, не пропадает, а «Классику» можно продолжить с этого уровня
  function quit() {
    if (!playing) return;
    if (G.mine) AK.Mine.saveBest(G);
    else if (!G.challenge) saveClassic(G.score);
    playing = A.playing = false;
    settingsPause = false;
    showPause(false);
    showOverlay('menu');
    sync();
  }
  // Панель настроек (settings.js). Посреди игры ставит её на паузу без меню — и снимает, когда закрыта.
  let settingsPause = false;
  function showSettings(on) {
    on = AK.Settings.toggle(on);
    if (on) cancelAim();
    overlay.inert = pauseMenu.inert = on;
    if (on && playing && !G.paused) { G.paused = true; A.playing = false; settingsPause = true; }
    else if (!on && settingsPause) { settingsPause = false; setPaused(false); }
    sync();
  }
  // Язык: выбранный в настройках, а без выбора — тот, что у игрока
  function useLang() {
    AK.I18n.use(AK.S.lang);
    last = {};
    syncMusic();
    syncFull();
    showBests();
    AK.Settings.refresh();
  }
  AK.Settings.onLang = useLang;

  // ---------- Ввод ----------
  const keys = {};
  function letGo() {
    for (const key in keys) keys[key] = false;
    dropFingers();
    G.input.fire = false;
  }
  function toWorldX(clientX) {
    const r = canvas.getBoundingClientRect();
    return ((clientX - r.left) / r.width) * 720;
  }
  function cancelAim() {
    if (!G.focus) return;
    G.focus.aim = null;
    G.input.held = G.input.fire = false;
  }
  // Пока идёт реклама, до игры не доходит ничего; первое же нажатие начинает игру и будит звук
  for (const type of ['pointerdown', 'pointerup', 'click', 'keydown']) window.addEventListener(type, e => {
    if (busy) { e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (type === 'click') return;
    if (type !== 'pointerup') touched = true;
    // iPhone разрешает включить звук только отпущенному пальцу
    if (!(playing && G.paused) && !document.hidden) A.init();
    sync();
  }, true);
  // Страница Poki длиннее игры: стрелки, пробел и колесо не должны её прокручивать
  const inPanel = e => e.target.closest?.('button, input, dialog, #settings');
  window.addEventListener('keydown', e => {
    if (['ArrowUp', 'ArrowDown', 'Space'].includes(e.code) && !inPanel(e)) e.preventDefault();
  });
  window.addEventListener('wheel', e => { if (!e.target.closest?.('dialog, #settings')) e.preventDefault(); }, { passive: false });
  // Касания. Первый палец (lead) только ведёт ракетку, а отпущенный на подаче — запускает мяч. Второй — кнопка:
  // магнит, пуск; лазер стреляет, пока прижат любой. Касаться можно и мимо поля: под ним ракетка встаёт точно
  // над пальцем, а сбоку повторяет его движения (grab — сдвиг между пальцем и ракеткой).
  const SWIPE = 1.4;        // во сколько раз ракетка быстрее пальца, который ведут сбоку от поля
  const TAKE_OVER = 20;     // px: оставшийся палец-кнопка, сдвинувшись дальше, сам берётся за ракетку
  const fingers = new Map(); // палец → clientX, где он коснулся
  let lead = null, grab = null;
  let petting = null; // палец, коснувшийся рыбки на подаче: { id, x, y } — погладит её, а мяч не пустит
  function hold() {
    G.input.held = fingers.size > 0;
    G.input.steer = fingers.size === 1 && lead !== null;
  }
  // Подсказка с движущейся картинкой: пальцем — пока игрок не наводил ракетку PAD_T секунд, мышью — пока мяч не
  // пролетал CLICK_T. Дальше её не видно никогда.
  const PAD_T = 12, CLICK_T = 2;
  let coachLeft = load('coached') ? 0 : null; // null — ещё неизвестно, чем играют
  function coach(dt, set) {
    const touch = coarse.matches;
    coachLeft ??= touch ? PAD_T : CLICK_T;
    const on = coachLeft > 0 && playing && !G.paused;
    set('pad', on, v => $('pad').classList.toggle('hidden', !v));
    if (!on) return;
    set('padDo', T(touch ? 'Drag here' : 'Move the mouse'), v => { $('padDo').textContent = v; });
    set('padTip', G.cav ? T(touch ? 'Hold to shoot' : 'Hold the button to shoot') : T(touch ? (G.state === 'play' && !G.balls.some(b => b.stuck) ? '2nd finger — magnet' : G.focus || AK.Sticky.held(G) ? 'Aim on the field' : 'Let go to launch')
      : G.focus || AK.Sticky.held(G) ? 'Hold, aim, let go' : 'Click to launch'), v => { $('padTip').textContent = v; });
    if (G.state !== 'play' || (touch && lead === null) || (coachLeft -= dt) > 0) return;
    save('coached', true);
  }
  // Прицел с липкой ракетки (sticky.js), пока на ней лежит мяч: палец, вставший на поле или заехавший туда с полосы, мышь с
  // зажатой кнопкой или пробел со стрелками показывают место, ракетка стоит, а отпустил — мяч полетел туда. Если есть и
  // другие мячи, первый палец и на поле ведёт ракетку, а целится второй. sight — чем целятся: id — палец, кнопка мыши
  // или 'Space', x, y — куда, done — отпустили: мяч уйдёт на ближайшем шаге. mouse — где мышь: луч смотрит на неё и без кнопки.
  let sight = null, mouse = null;
  const REACH = 500; // px: на таком расстоянии от мяча точка, которую двигают стрелки
  const onField = e => AK.Sticky.held(G) && AK.Sticky.aims(G, worldY(e));
  function aimAt(e) { sight = { id: e.pointerId, x: toWorldX(e.clientX), y: worldY(e) }; }
  function shoot() { if (G.paused) sight = null; else sight.done = G.input.fire = true; }
  function keyAim(turn) { // пробел: точка на том же луче, что и был; стрелки ведут её по кругу
    const b = G.balls.find(b => b.stuck && b.held && !b.hop), a = AK.Sticky.angle(G, b) + turn;
    sight = { id: 'Space', x: b.x + Math.cos(a) * REACH, y: b.y + Math.sin(a) * REACH };
  }
  function sightStep() { // перед каждым кадром игры
    if (sight && !sight.done && !AK.Sticky.held(G)) sight = null; // улетел сам: бонус кончился
    G.input.point = sight || mouse;
  }
  function dropFingers() { fingers.clear(); lead = grab = sight = tap = null; hold(); }
  // Двойной тап любым пальцем или двойной щелчок — залп водомёта (pump.js): оба касания короткие и в одном месте
  const TAP = 260, TAP_GAP = 330, TAP_NEAR = 70; // мс; мс; px экрана
  let tap = null; // прошлое касание: id, t, x, y; up — когда отпустили
  const far = (e, d) => Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > d;
  function tapDown(e) {
    const now = e.timeStamp, twice = tap?.up && now - tap.up < TAP_GAP && !far(e, TAP_NEAR); // когда коснулись, а не когда страница успела это заметить
    tap = twice ? null : { id: e.pointerId, t: now, x: e.clientX, y: e.clientY, up: 0 };
    if (twice) cannon();
  }
  function tapUp(e) {
    if (tap?.id !== e.pointerId || tap.up) return;
    if (e.timeStamp - tap.t < TAP && !far(e, 24)) tap.up = e.timeStamp; else tap = null;
  }
  function cannon() {
    if (G.paused || !AK.Pump.fire(G) || AK.Pump.known) return;
    AK.Pump.known = true; save('cannon', true); // научился — больше не подсказываем
  }
  AK.Pump.known = !!load('cannon');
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
    mouse = null;
    if (onField(e) && !sight && (lead !== null || !AK.Sticky.busy(G))) { if (lead === null) { lead = e.pointerId; grab = null; } aimAt(e); }
    else { tapDown(e); if (lead === null) takeLead(e); else if (!G.focus?.aim) G.input.fire = true; }
    hold();
  }
  function touchUp(e) {
    const known = fingers.delete(e.pointerId), aimed = sight?.id === e.pointerId;
    tapUp(e);
    if (aimed) { if (e.type === 'pointerup') shoot(); else sight = null; }
    if (known && e.pointerId === lead) {
      lead = null;
      // в головоломке подают прицелом; из пушки стреляют так же, как подают
      const pet = petting?.id === e.pointerId && Math.abs(e.clientX - petting.at) < 14 && AK.Pals.pet(G, petting.x, petting.y);
      if (e.type === 'pointerup' && (G.state === 'serve' || AK.Gear.loaded(G) || (G.balls.some(b => b.stuck) && !sight)) && !G.focus && !G.paused && !pet) G.input.fire = true;
    }
    hold();
  }
  const worldY = e => {
    const rect = wrap.getBoundingClientRect();
    return (e.clientY - rect.top) * G.H / rect.height;
  };
  window.addEventListener('pointermove', e => {
    const aim = G.focus?.aim;
    if (aim) { if (aim.control === e.pointerId) AK.Focus.point(aim, toWorldX(e.clientX), worldY(e)); }
    else if (sight?.id === e.pointerId && !sight.done) { // с поля обратно на полосу — палец снова ведёт ракетку
      if (e.pointerType !== 'touch' || onField(e)) aimAt(e); else { sight = null; if (e.pointerId === lead) steerTo(e); }
    } else if (e.pointerType !== 'touch' || !fingers.size) {
      if (sight?.id !== 'Space') G.input.x = toWorldX(e.clientX);
      mouse = e.pointerType !== 'touch' && AK.Sticky.aims(G, worldY(e)) ? { x: toWorldX(e.clientX), y: worldY(e) } : null;
    } else if (e.pointerId === lead) { if (onField(e) && !sight && !AK.Sticky.busy(G)) aimAt(e); else steerTo(e); }
    else if (lead === null && Math.abs(e.clientX - fingers.get(e.pointerId)) > TAKE_OVER) { takeLead(e); hold(); }
  });
  function pressField(e) {
    if (AK.Settings.open) { showSettings(false); return; } // клик мимо панели закрывает её
    if (G.paused) { setPaused(false); return; }
    const touch = e.pointerType === 'touch';
    if (G.focus?.aim) { if (touch) touchDown(e); return; }
    // Внизу остаётся полоса для ведения ракетки пальцем, магнита и лазера.
    if (G.focus && (G.state === 'serve' ? !touch || worldY(e) < G.H : worldY(e) < 720) && AK.Focus.begin(G, e.pointerId)) {
      canvas.setPointerCapture(e.pointerId);
      AK.Focus.point(G.focus.aim, toWorldX(e.clientX), worldY(e));
      return;
    }
    if (touch) { petting = { id: e.pointerId, at: e.clientX, x: toWorldX(e.clientX), y: worldY(e) }; touchDown(e); return; }
    if (AK.Pals.pet(G, toWorldX(e.clientX), worldY(e))) return;
    if (onField(e)) { aimAt(e); canvas.setPointerCapture?.(e.pointerId); return; }
    tapDown(e);
    G.input.x = toWorldX(e.clientX);
    G.input.fire = G.input.held = true;
    G.input.steer = false;
  }
  canvas.addEventListener('pointerdown', pressField);
  // Рядом с полем (под ним или сбоку) мышь работает так же, как на поле, а палец только ведёт ракетку. Прозрачные
  // для касаний части отдают его body.
  document.body.addEventListener('pointerdown', e => {
    if (e.target !== document.body) return;
    if (AK.Settings.open) { showSettings(false); return; }
    if (!overlay.classList.contains('hidden') || !playing) return;
    if (e.pointerType !== 'touch') pressField(e);
    else if (!G.paused) touchDown(e);
  });
  $('wrap').addEventListener('pointerdown', e => {
    if (e.target === wrap && AK.Settings.open) showSettings(false);
  });
  window.addEventListener('pointerup', e => {
    if (e.pointerType === 'touch') touchUp(e); else { tapUp(e); G.input.held = false; if (sight?.id === e.pointerId) shoot(); }
    if (G.focus?.aim?.control === e.pointerId) {
      AK.Focus.point(G.focus.aim, toWorldX(e.clientX), worldY(e));
      AK.Focus.release(G);
    }
  });
  window.addEventListener('pointercancel', e => {
    if (G.focus?.aim?.control === e.pointerId) cancelAim();
    if (e.pointerType === 'touch') touchUp(e); else { G.input.held = false; sight = null; }
  });
  window.addEventListener('blur', () => {
    if (G.focus?.aim) setPaused(true);
    letGo();
  });

  // ---------- Кнопки ----------
  const help = $('help');
  // «Настоящий герой» (badges.js): дочитал до конца — и не за пару секунд
  const READ = 8000;
  let readFrom = 0;
  const read = () => {
    if (help.open && performance.now() - readFrom >= READ && help.scrollTop + help.clientHeight >= help.scrollHeight - 12) AK.Badges.on('hero');
  };
  $('guide').addEventListener('click', () => { help.showModal(); help.scrollTop = 0; readFrom = performance.now(); setTimeout(read, READ + 50); });
  help.addEventListener('scroll', read);
  $('closeSettings').addEventListener('click', () => showSettings(false));
  $('options').addEventListener('click', () => showSettings());
  $('goClassic').addEventListener('click', () => start('classic'));
  $('newGame').addEventListener('click', () => start('classic', null));
  $('goMine').addEventListener('click', () => { AK.Body.from = inside; start('mine'); });
  $('again').addEventListener('click', () => { if (!tooSoon()) again(); });
  $('fresh').addEventListener('click', () => { if (!tooSoon()) again(true); });
  $('revive').addEventListener('click', () => { if (!tooSoon()) revive(); });
  $('overMenu').addEventListener('click', () => showOverlay('menu'));
  $('overFish').addEventListener('click', () => { if (!tooSoon()) start(mode); });
  $('fishes').addEventListener('click', () => AK.Chart.album());
  for (const id of ['badges', 'overBadges', 'pauseBadges']) $(id).addEventListener('click', () => { if (!tooSoon()) AK.Patches.show(); });
  let pickerPause = false;
  function choosePuzzle(index, from = null) {
    puzzleIndex = index;
    if (AK.Levels[index].floors && AK.Tower.from !== from) AK.UI.floor(AK.Tower.from = from); // башню — с начала или с чекпойнта
    AK.Cavalry.from = Number(from) || 0; // и кавалерию
    AK.Geode.from = AK.Geode.valid(from) ? from : null; // и глыбу
    AK.Disco.from = AK.Disco.valid(from) ? from : null; // и зеркальный шар
    pickerPause = false;
    closePuzzles();
    start('puzzle');
  }
  function openPuzzles() {
    pickerPause = playing && !G.paused;
    if (pickerPause) setPaused(true);
    const tones = {
      lighthouse: '#ffcf77', twins: '#57efff', locks: '#ff9c65', eclipse: '#ef93ff',
      mirrors: '#b8dcff', fuse: '#ff7d5c', express: '#9be37a', bells: '#ffe27a',
      wormholes: '#b79bff', tides: '#4fb4ff', dipper: '#fff1c2', kraken: '#4fe0b6',
      foundry: '#ff8a3c', safe: '#a9c1e8', printers: '#5cf0d2', battery: '#ffb547', tailwind: '#8fe6ff', pinball: '#ff7ad0',
      clocktower: '#ffc35c', echo: '#7fb6ff', cavalry: '#6ff0d8', geode: '#d3a4ff', disco: '#ff9ed8',
    };
    list.replaceChildren();
    AK.Levels.forEach(({ title, name, floors, focus: { id } }, i) => {
      const b = document.createElement('button'), best = records[id];
      b.style.setProperty('--tone', tones[id]);
      b.innerHTML = `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><use href="#icon-${id}"/></svg>
        <i>${i + 1}</i><b>${T(title)}<small>${T(name)}</small></b>
        <span class="result">${stars(best.stars)}</span>`;
      if (best.strokes && !AK.Deals.DEAL[id]) b.title = T('Shots · {0}', best.strokes);
      const { sharp } = AK.Deals.of(id);
      if (sharp) { const s = document.createElement('u'); s.textContent = '◎ ' + sharp; s.title = T('Exact wins: {0}', sharp); b.querySelector('.result').append(s); }
      b.addEventListener('click', () => choosePuzzle(i));
      b.dataset.i = i;
      list.append(b);
      if (['clocktower', 'echo', 'cavalry', 'geode', 'disco'].includes(id)) b.className = 'big'; // большие — во всю ширину
      // начатые — ещё и с кнопкой «Продолжить»
      const from = floors ? AK.Tower.from : id === 'cavalry' ? wave : id === 'geode' ? rock : id === 'disco' ? globe : null;
      if (!from) return;
      const c = document.createElement('button');
      c.className = 'more'; // рядом со своей карточкой
      c.innerHTML = `<b>${T('CONTINUE')}<small>${floors ? T('Floor {0}', from.floor + 1) : id === 'geode' || id === 'disco' ? T('Opened {0} %', Math.round(from.done * 100)) : T('Wave {0}', from + 1)}</small></b>`;
      c.addEventListener('click', () => choosePuzzle(i, from));
      list.append(c);
    });
    picker.showModal();
    AK.R.geodeArt(true); AK.R.discoArt(true); // картинки жеоды и бального зала — заранее, пока выбирают
    // открывается на той, что выбирали последней
    const here = list.querySelector(`[data-i="${puzzleIndex}"]`);
    here.focus({ preventScroll: true });
    roll.scrollTop = here.offsetTop - list.offsetTop - (roll.clientHeight - here.offsetHeight) / 2;
    rolled();
  }
  // Полоса прокрутки: где мы в списке и сколько его всего. Её можно и тащить
  const roll = $('puzzleRoll'), bar = $('puzzleBar'), thumb = bar.firstElementChild;
  function rolled() {
    if (!picker.open) return;
    const view = roll.clientHeight, all = roll.scrollHeight, far = all - view, at = clamp(roll.scrollTop, 0, Math.max(0, far));
    bar.hidden = far < 2;
    roll.style.setProperty('--up', Math.min(1, at / 40)); roll.style.setProperty('--down', Math.min(1, Math.max(0, far - at) / 40));
    if (far < 2) return;
    bar.style.top = roll.offsetTop + 'px';
    const track = bar.clientHeight, size = Math.max(44, track * view / all);
    thumb.style.height = size + 'px'; thumb.style.transform = `translateY(${(track - size) * at / far}px)`;
  }
  roll.addEventListener('scroll', rolled, { passive: true });
  window.addEventListener('resize', rolled);
  let held = null; // за какое место ползунка взялись, px
  const drag = e => { const r = bar.getBoundingClientRect(), size = thumb.offsetHeight; roll.scrollTop = (e.clientY - r.top - held) / Math.max(1, r.height - size) * (roll.scrollHeight - roll.clientHeight); };
  bar.addEventListener('pointerdown', e => {
    const r = thumb.getBoundingClientRect();
    held = e.clientY >= r.top && e.clientY <= r.bottom ? e.clientY - r.top : r.height / 2;
    bar.setPointerCapture(e.pointerId); bar.classList.add('held'); drag(e);
  });
  bar.addEventListener('pointermove', e => { if (held !== null) drag(e); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) bar.addEventListener(type, () => { held = null; bar.classList.remove('held'); });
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
  // Пауза — по касанию, а не по click: пока другой палец ведёт ракетку, click на телефоне не приходит.
  // С клавиатуры приходит только click (detail — 0).
  $('pause').addEventListener('pointerdown', () => setPaused(!G.paused));
  $('pause').addEventListener('click', e => { if (!e.detail) setPaused(!G.paused); e.currentTarget.blur(); });
  $('resume').addEventListener('click', () => { // экран разворачивается (fullscreen.js) — мяч подождёт
    if (AK.Full.going) AK.Full.going.then(() => setPaused(false)); else setPaused(false);
  });
  $('musicToggle').addEventListener('click', toggleMusic);
  $('pauseOptions').addEventListener('click', () => showSettings(true));
  // Полный экран (fullscreen.js). Значок в меню говорит, что будет сейчас, строка в паузе — что выбрано
  const syncFull = () => {
    $('fullBtn').hidden = $('fullToggle').hidden = !AK.Full.can;
    $('fullBtn').classList.toggle('on', AK.Full.on);
    $('fullState').textContent = T(AK.Full.want ? 'on' : 'off');
  };
  $('fullBtn').addEventListener('click', () => AK.Full.set(!AK.Full.on));
  $('fullToggle').addEventListener('click', () => AK.Full.set(!AK.Full.want));
  window.addEventListener('pointerup', e => {
    if (AK.Full.want && (!playing || G.paused) && !e.target.closest?.('#fullBtn, #fullToggle')) AK.Full.enter();
  }, true);
  AK.Full.onChange = thrown => {
    syncFull();
    if (thrown) { dropFingers(); setPaused(true); } // задел край телефона — мяч не должен пропасть
    if (AK.Full.going) AK.Full.going.then(resize); else setTimeout(resize, 350);
  };
  $('toMenu').addEventListener('click', quit);

  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; // это клавиши браузера
    if (picker.open) {
      const i = Number(e.key) - 1;
      if (list.children[i]) choosePuzzle(i);
      else if (/^Arrow/.test(e.code)) { // по карточкам, с края на край
        e.preventDefault();
        const n = list.children.length, current = Math.max(0, [...list.children].indexOf(document.activeElement));
        const side = { ArrowRight: 1, ArrowLeft: -1 }[e.code];
        if (side) { list.children[(current + side + n) % n].focus(); return; }
        // вверх и вниз — та карточка соседнего ряда, что стоит под левым краем этой: в нижнем ряду они шире
        const at = [...list.children].map(b => b.getBoundingClientRect()), rows = [...new Set(at.map(r => Math.round(r.top)))].sort((a, b) => a - b);
        const top = rows[(rows.indexOf(Math.round(at[current].top)) + (e.code === 'ArrowUp' ? -1 : 1) + rows.length) % rows.length], x = at[current].left + Math.min(...at.map(r => r.width)) / 2;
        const away = r => Math.max(r.left - x, x - r.right, 0), row = at.filter(r => Math.round(r.top) === top);
        list.children[at.indexOf(row.reduce((a, r) => (away(r) < away(a) ? r : a)))].focus();
      }
      return;
    }
    if (AK.Chart.open) { // пробел и ввод — «Играть», где бы ни был фокус, кроме самих кнопок
      if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat && !e.target.closest?.('button')) { e.preventDefault(); AK.Chart.play(); }
      return;
    }
    if (help.open || AK.Voyage.open || AK.Fork.open || $('album').open || AK.Patches.open || (AK.Settings.open && e.code !== 'KeyO' && e.code !== 'Escape')) return;
    if ((e.code === 'Space' || e.code === 'Enter') && e.target.closest?.('button')) return;
    keys[e.code] = true;
    // Удержание повторяет клавишу раз тридцать в секунду, а нужно оно только пробелу
    if (e.repeat && e.code !== 'Space') return;
    const menu = !overlay.classList.contains('hidden');
    if (menu && (tooSoon() || overlay.dataset.screen === 'load')) return;
    switch (e.code) {
      case 'Space': case 'Enter':
        if (menu) {
          if (!e.repeat) { if (overlay.dataset.screen === 'over') again(); else start('classic'); }
          break;
        }
        if (e.code === 'Enter' || G.focus?.aim) break;
        if (G.paused) { if (!e.repeat) setPaused(false); break; }
        if (veil.classList.contains('on')) break;
        if (!e.repeat && AK.Focus.begin(G, 'Space')) break;
        if (sight) break;
        if (!e.repeat && AK.Sticky.held(G)) { keyAim(0); break; }
        if (!e.repeat) G.input.fire = true;
        G.input.held = true;
        break;
      case 'ArrowUp': if (playing && !menu) cannon(); break;
      case 'Escape': if (AK.Settings.open) { showSettings(false); break; } // fallthrough
      case 'KeyP': setPaused(!G.paused); break;
      case 'KeyO': showSettings(); break;
      case 'KeyM': {
        const on = toggleMusic();
        if (playing && !G.paused) AK.UI.banner(T(on ? 'MUSIC ON' : 'MUSIC OFF'), '', 1.2);
        break;
      }
    }
  });
  window.addEventListener('keyup', e => {
    keys[e.code] = false;
    if (e.code === 'Space') {
      G.input.held = false;
      if (G.focus?.aim?.control === 'Space') AK.Focus.release(G);
      if (sight?.id === 'Space') shoot();
    }
  });
  document.addEventListener('visibilitychange', () => {
    resumed = true;
    if (document.hidden) { dropFingers(); setPaused(true); A.sleep(); }
  });
  window.addEventListener('resize', resize);
  // Телефон повернули — поле переехало из-под пальцев
  matchMedia('(orientation: portrait)').addEventListener('change', () => { if (coarse.matches) { dropFingers(); setPaused(true); } });

  // Браузер отнял видеокарту (renderer.js): игра ждёт на паузе. Обычно он тут же возвращает её сам; если нет,
  // остаётся перезагрузить страницу.
  const err = $('err');
  let lostTimer = 0;
  R.onLost = () => {
    setPaused(true);
    document.body.classList.add('lost');
    err.textContent = T('Graphics were switched off by the browser. Restoring…');
    err.onclick = null;
    clearTimeout(lostTimer);
    lostTimer = setTimeout(() => {
      err.textContent = T('Graphics did not come back. Tap here to reload.');
      err.onclick = () => location.reload();
    }, 4000);
  };
  R.onRestore = () => {
    clearTimeout(lostTimer);
    document.body.classList.remove('lost');
    warmed = 0;
    applyQuality(true);
  };

  // ---------- Старт ----------
  useLang();
  function noGl() {
    layout();
    document.body.classList.add('lost');
    err.textContent = T('This browser does not support WebGL2.');
    overlay.classList.add('hidden');
  }
  if (!R.init(canvas)) { noGl(); return; }
  applyQuality(true);
  if (!R.software) { // без видеокарты фону лучше постоять
    AK.Sky.init($('live'));
    AK.Sky.whenReady(R.warmSky);
  }
  G.newGame(randomSeed(), true);
  // Кто здесь впервые, попадает сразу на первый уровень; остальных — и по ссылке на уровень — ждёт меню. SDK готовится дольше
  // игры, и ждать его незачем.
  AK.Poki.init().then(() => { layout(); if (!AK.S.lang && AK.I18n.detect() !== AK.I18n.lang) useLang(); });
  if (load('coached') || loadRun()?.level > 1 || duel || storey || riddle >= 0) showOverlay('menu');
  else begin('classic');
  AK.Poki.loaded();

  // Живой фон страницы: в меню — в полную силу, в игре виден только по краям от поля и бережёт видеокарту. На
  // телефоне в игре он стоит: видно его там мало, а второй холст сбивает кадры и греет телефон.
  function backdrop(now, menu) {
    const s = wrap.style;
    if (menu) AK.Sky.frame(now, { light: R.weakGpu });
    else if (coarse.matches) AK.Sky.still();
    else if (!R.skyEvery) AK.Sky.hold();
    else AK.Sky.frame(now, { fps: R.weakGpu ? 15 : 20, light: true, hole: [s.left, s.top, s.width, s.height].map(parseFloat) });
  }
  // Пока открыто меню, доделываем то, что иначе сорвало бы первые кадры игры: рисуем её кадр под меню, как только
  // собрались программы, и ещё один, когда загрузились кадры взрывов и морское дно. Дольше WARM_MS не ждём.
  const WARM_MS = 6000;
  let warmed = 0;
  function warmUp(now) {
    if (warmed > 1 || (warmed && now < WARM_MS && !(R.blastReady && (!AK.Deep.depth || R.reefReady())))) return;
    warmed++;
    R.warm(() => AK.Draw.frame(G.time));
  }
  // Собрались ли программы. Без главных из них играть нельзя, без света — можно, но ступени качества тогда другие.
  function settled() {
    const gi = R.giAvailable;
    try { if (!R.settle(false)) return false; } catch (e) { console.error(e); R.ok = false; noGl(); return false; }
    if (gi !== R.giAvailable) applyQuality(true);
    return true;
  }
  // «Жеода», «Последний танец» и живой корабль ждут своих картинок и программ (R.coming) в темноте: поле закрыто, игра стоит, в глубине разгорается
  // лампа. Потом темнота тает. Дольше WAIT с не ждём — уровень начнётся нарисованным просто
  const WAIT = 30, veil = $('veil');
  let waited = 0, rounds = 0;                    // rounds — кадры под занавесом: первый кадр уровня бывает долгим
  function night(dt) {
    const name = playing && (G.geode ? 'geode' : G.disco ? 'disco' : G.mine && AK.Fleet.KINDS[G.mine.name].live ? 'flesh' : ''), share = name ? R.coming(name) : null;
    waited = share === null ? 0 : waited + dt;
    const wait = share !== null && waited < WAIT;
    if (wait) { rounds = 3; G.input.fire = false; veil.style.setProperty('--k', share.toFixed(2)); AK.UI.hud(dt); }
    else if (rounds) rounds--;
    veil.classList.toggle('on', wait || rounds > 0);
    return wait;
  }
  let lastT = performance.now(), lastTick = lastT, lastRaw = 0;
  function frame(now) {
    requestAnimationFrame(frame); // сразу: ошибка в одном кадре не должна остановить игру насовсем
    sync();
    A.keep(now);
    const tick = now - lastTick;
    lastTick = now;
    // В меню видна только панорама. Скрытая сцена не расходует GPU
    // и не участвует в подборе качества. Без видеокарты (R.onLost) рисовать нечем, а в рекламу — незачем.
    const over = overlay.dataset.screen === 'over' && G.state === 'over'; // поле видно и под надписями конца игры
    const menu = !overlay.classList.contains('hidden') && !over;
    R.skipped = !menu && !busy && !resumed && early(now - lastT, tick);
    if (R.skipped) return;
    if (!busy) backdrop(now, menu);
    const ready = R.ok && settled();
    if (ready && menu && !busy && !R.software) warmUp(now);
    if (busy || menu || !ready || night(Math.min(now - lastT, 1000) / 1000)) {
      if (menu && !busy && overlay.dataset.screen === 'menu') AK.Badges.tick(G, Math.min(now - lastT, 1000) / 1000, 'menu');
      lastT = now;
      resumed = true;
      return;
    }
    // Время игры — среднее за два кадра: если кадры всё же идут неровно, 1, 3, 1, 3, на экран они ложатся поровну, и
    // мяч должен сдвигаться поровну
    const raw = now - lastT, long = Math.min(raw, 50), dt = (resumed ? long : (long + lastRaw) / 2) / 1000;
    lastRaw = long;
    if (kindNow() !== kind) turn(kindNow());
    adapt(raw);
    lastT = now;
    const dir = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
    const aim = G.focus?.aim;
    if (dir && aim) {
      const speed = keys.ShiftLeft || keys.ShiftRight ? 0.36 : 1.65;
      AK.Focus.steer(aim, aim.angle + dir * speed * dt);
    } else if (dir && sight?.id === 'Space') { if (AK.Sticky.held(G)) keyAim(dir * (keys.ShiftLeft || keys.ShiftRight ? 0.36 : 1.65) * dt); }
    else if (dir) {
      mouse = null;
      if (Math.abs(G.input.x - G.paddle.x) > 120) G.input.x = G.paddle.x;
      G.input.x = Math.max(0, Math.min(720, G.input.x + dir * 900 * dt));
    }
    sightStep();
    G.update(dt);
    if (sight?.done && !G.input.fire) sight = null; // на частом экране шаг игры бывает не в каждом кадре
    AK.Draw.frame(G.time);
    AK.UI.hud(dt);
    if (playing) AK.Badges.tick(G, Math.min(raw, 1000) / 1000, AK.Chart.open ? '' : 'game');
    if (playing) AK.UI.intensity();
  }
  requestAnimationFrame(frame);
  if (storey || act || riddle >= 0) openPuzzles();
  if (riddle >= 0) { puzzleIndex = riddle; list.querySelector(`[data-i="${riddle}"]`).focus(); }
  // Для тестов и съёмки: начать заданную игру без меню и рекламы
  AK.play = (m, run) => { touched = true; begin(m, run); };
  AK.playPuzzle = i => { puzzleIndex = i; AK.play('puzzle'); };
})(window.AK);
