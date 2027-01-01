'use strict';
// Чёрный ящик: игра на нашем сайте пишет в память последние минуты — время каждого кадра и его частей, что было
// на поле, события, — а кнопка «Запись игры» в паузе и в настройках отдаёт всё это файлом. Разбирает файл
// tools/recording.cjs. Сам ящик ничего никуда не отправляет.
// Работает только на нашем домене (и при разработке, с ?record в адресе), а в сборку для Poki не попадает вовсе
// (tools/poki-build.cjs). Игра о нём не знает: он загружается последним и оборачивает её функции снаружи.
(function (AK) {
  const LOCAL = /^(localhost|127\.0\.0\.1|)$/.test(location.hostname) && new URLSearchParams(location.search).has('record');
  if (location.hostname !== 'dinoel.github.io' && !LOCAL) return;
  const { G, R, GI, UI } = AK, now = () => performance.now(), $ = id => document.getElementById(id);

  // ---------- Что меряем ----------
  // Столбцы кадра. Время — в десятых миллисекунды: точнее браузер и сам не скажет
  const UNIT = 10, MAX = 65535, N = 1 << 16; // N кадров — 18 минут при 60 кадрах в секунду
  const PARTS = { // внутри расчёта и рисования
    water: [[AK.Water, 'step']], sea: [[AK.Seabed, 'update'], [AK.Deep, 'step']], fish: [[AK.Pals, 'step'], [AK.Shoal, 'step']],
    machines: [[AK.Gear, 'step'], [AK.Ufo, 'step'], [AK.Seas, 'step'], [AK.Puzzle, 'step'], [AK.Mine, 'step']], blast: [[AK.Blast, 'step']],
    dLight: [[GI, 'begin'], [GI, 'finish']], dSea: [[AK.Seabed, 'draw'], [AK.Deep, 'draw']], dFish: [[AK.Pals, 'draw'], [AK.Shoal, 'draw']],
    dBlast: [[AK.Blast, 'draw']], show: [[AK.Show, 'update']],
  };
  // raw — от прошлого кадра до этого (0 — первый после паузы), late — на сколько он начался позже, чем обещал браузер,
  // update и draw — расчёт и рисование, rest — остальное в кадре (подписи, фон), tick — таймеры (музыка) с прошлого
  // кадра, touch — сколько касание ждало своей очереди, gpu… — видеокарта, если браузер это говорит: весь кадр и по частям; дальше
  // — части, а за ними не время, а числа
  const TIMES = ['raw', 'late', 'update', 'draw', 'rest', 'tick', 'touch', 'gpu', 'gpuLight', 'gpuPrep', 'gpuBack', 'gpuMain', 'gpuPost', ...Object.keys(PARTS)];
  R.gpuParts = true;
  const COUNTS = ['particles', 'debris', 'balls', 'x', 'input'];
  const cols = {};
  for (const k of ['t', ...TIMES, ...COUNTS]) cols[k] = k === 't' ? new Uint32Array(N) : new Uint16Array(N);
  let n = 0; // сколько кадров записано всего; в кольце — последние N
  const acc = {}; // набежало в этом кадре
  for (const k of TIMES) acc[k] = 0;

  function clock(obj, name, key) {
    const f = obj && obj[name];
    if (typeof f !== 'function') return;
    obj[name] = function (...a) {
      const t = now();
      try { return f.apply(this, a); } finally { acc[key] += now() - t; }
    };
  }
  for (const key in PARTS) for (const [obj, name] of PARTS[key]) clock(obj, name, key);
  clock(AK.Draw, 'frame', 'draw');
  let ran = false; // в этом кадре игра шла
  const update = G.update;
  G.update = function (dt) {
    const t = now();
    ran = !G.paused;
    try { return update.call(this, dt); } finally { acc.update += now() - t; }
  };
  // таймеры: на них живёт музыка
  for (const name of ['setInterval', 'setTimeout']) {
    const f = window[name];
    window[name] = (fn, ms, ...a) => f(typeof fn !== 'function' ? fn : (...b) => { const t = now(); try { fn(...b); } finally { acc.tick += now() - t; } }, ms, ...a);
  }

  for (const type of ['pointerdown', 'pointermove']) addEventListener(type, e => { acc.touch = Math.max(acc.touch, now() - e.timeStamp); }, { capture: true, passive: true });

  // ---------- Кадр ----------
  const raf = window.requestAnimationFrame;
  let last = 0, gap = true;
  window.requestAnimationFrame = fn => raf.call(window, stamp => {
    const t0 = now();
    ran = R.skipped = false;
    for (const k of TIMES) if (k !== 'tick' && k !== 'touch') acc[k] = 0;
    // R.skipped — игра нарочно рисует через обновление экрана (main.js): это обновление — часть того же промежутка
    try { fn(stamp); } finally { if (!R.skipped) { if (ran) frame(stamp, t0, now()); else gap = true; last = stamp; acc.tick = acc.touch = 0; } }
  });
  // Телефон не говорит, сколько видеокарта рисует кадр. Поэтому раз в PROBE кадров ставим в её очередь метку и смотрим,
  // через сколько после рисования она до неё дошла: это время кадра вместе с очередью. Точность — пара мс
  const PROBE = 16;
  let probe = null, guess = 0;
  function ask(t0) {
    const gl = !R.gpu && !probe && R.ok && $('gl').getContext('webgl2'), sync = gl && gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) return;
    gl.flush();
    probe = sync;
    let before = now();
    const look = () => {
      const t = now(), done = gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED;
      if (!done && t - t0 < 200) { before = t; setTimeout(look, 1); return; }
      gl.deleteSync(sync);
      probe = null;
      if (done) guess = (before + t) / 2 - t0;
    };
    setTimeout(look, 1);
  }
  const put = (k, i, v) => { cols[k][i] = v > MAX ? MAX : v > 0 ? v : 0; };
  function frame(stamp, t0, t1) {
    const i = n++ % N, inp = G.input;
    acc.raw = gap ? 0 : stamp - last; acc.late = t0 - stamp; acc.rest = t1 - t0 - acc.update - acc.draw;
    if (R.gpu) { acc.gpu = R.gpu.frame; acc.gpuLight = R.gpu.gi; acc.gpuPrep = R.gpu.prep; acc.gpuBack = R.gpu.back; acc.gpuMain = R.gpu.main; acc.gpuPost = R.gpu.post; } else { acc.gpu = guess; if (n % PROBE === 0) ask(t1); }
    gap = false;
    cols.t[i] = stamp;
    for (const k of TIMES) put(k, i, Math.round(acc[k] * UNIT));
    put('particles', i, G.particles.length); put('debris', i, G.debris.length + G.blasts.length * 256); put('balls', i, G.balls.length);
    put('x', i, Math.round(inp.x * 10)); put('input', i, (inp.fire ? 1 : 0) + (inp.held ? 2 : 0) + (inp.steer ? 4 : 0));
    if (hud) live(acc.raw);
  }

  // ---------- Что было на поле и события ----------
  const SHOTS = 2400, shots = [], EVENTS = 4000, events = []; // снимок — раз в полсекунды
  const push = (list, max, x) => { list.push(x); if (list.length > max) list.splice(0, max >> 2); };
  const log = (what, data) => push(events, EVENTS, [Math.round(now()), what, data]);
  const r = Math.round, len = a => (a ? a.length : 0);
  let was = '', paused = true;
  function shot() {
    if (paused !== G.paused) log((paused = G.paused) ? 'pause' : 'resume'); // паузу часто ставят сразу после тормозов
    const c = $('gl'), look = [c.width, c.height, GI.quality, R.giOn ? R.giEvery : 0, R.aa ? 1 : 0, R.skyEvery, AK.S.graphics, R.pace ? 'pace ' + R.pace.toFixed(1) : ''].join(' ').trim();
    if (look !== was) { log('picture', look); was = look; }
    if (document.hidden || G.demo) return;
    const b = G.boss, ctx = AK.A.ctx, m = AK.Music.state();
    push(shots, SHOTS, [r(now()), G.state + (G.paused ? ' paused' : ''), G.level, G.score, G.lives, r(G.paddle.x), G.balls.slice(0, 6).map(q => [r(q.x), r(q.y), r(q.vx), r(q.vy)]),
      G.bricks.reduce((s, k) => s + (k.alive ? 1 : 0), 0), [len(G.particles), len(G.debris), len(G.blasts), len(G.waves), len(G.powerups), len(G.shots), len(G.lasers), len(G.popups), len(G.food)],
      b ? [b.kind, r(b.c?.x || 0), r(b.c?.y || 0), b.mad ? 1 : 0] : 0, Object.keys(G.pw).filter(k => G.pw[k] > 0).join(' '), Math.round((G.pace || 1) * 100),
      m ? [m.piece, m.energy === undefined ? -1 : r(m.energy * 10)] : 0, AK.Orchestra.stats().voices, ctx ? r(ctx.currentTime * 1000 - now()) : 0,
      performance.memory ? r(performance.memory.usedJSHeapSize / 1e5) / 10 : 0]);
  }
  const SHOT = ['t', 'state', 'level', 'score', 'lives', 'paddle', 'balls [x y vx vy]', 'bricks', 'particles debris blasts waves powerups shots lasers popups food', 'boss [kind x y mad]', 'bonuses', 'pace %',
    'music [piece energy×10]', 'voices', 'audio clock − page clock, ms', 'heap, MB'];
  // события моря (events.js)
  let sea = null;
  setInterval(() => { if (G.event !== sea) { sea = G.event; if (sea && !G.demo) log('sea', sea.kind); } }, 250);
  setInterval(shot, 500);
  let over = false; // уровень пройден: игра зовёт levelDone каждый кадр, пока не начнётся следующий
  const start = G.startLevel;
  G.startLevel = function (...a) {
    const v = start.apply(this, a);
    over = false;
    level();
    return v;
  };
  function level() {
    if (!G.demo) log('level', { mode: G.mine ? 'mine' : G.challenge ? 'puzzle' : 'classic', level: G.level, seed: G.seed, title: G.lv.title, boss: G.boss ? G.boss.kind : undefined, gears: (G.gears || []).map(g => g.kind).join(' ') || undefined, fish: G.fishes.map(f => f.role).join(' '), skill: Math.round(AK.Flow.skill * 100) / 100 });
  }
  if (G.lv) level(); // первый уровень мог начаться раньше нас
  for (const [obj, name, what] of [[AK.Music, 'scene', 'music'], [AK.Music, 'event', 'music event'], [UI, 'gameOver', 'game over'], [UI, 'levelDone', 'level done']]) {
    const f = obj[name];
    obj[name] = function (...a) {
      if (name !== 'levelDone' || !over) log(what, typeof a[0] === 'string' ? a[0] : undefined);
      if (name === 'levelDone') over = true;
      return f.apply(this, a);
    };
  }
  document.addEventListener('visibilitychange', () => log(document.hidden ? 'hidden' : 'visible'));
  addEventListener('resize', () => log('resize', innerWidth + '×' + innerHeight));
  addEventListener('error', e => log('error', `${e.message} ${(e.filename || '').split('/').pop()}:${e.lineno}`));
  addEventListener('unhandledrejection', e => log('error', String(e.reason)));
  $('gl').addEventListener('webglcontextlost', () => log('gpu lost'));
  // раскодирование записей музыки идёт рядом с игрой и занимает процессор
  const OC = window.OfflineAudioContext && window.OfflineAudioContext.prototype, decode = OC && OC.decodeAudioData;
  if (decode) OC.decodeAudioData = function (data, ...a) {
    const t = now(), kb = data.byteLength >> 10, p = decode.call(this, data, ...a);
    Promise.resolve(p).then(() => log('decoded', { kb, ms: r(now() - t) }), () => {});
    return p;
  };
  // Chrome сам называет долгие кадры и то, что в них считалось
  const watch = (type, fn) => { try { new PerformanceObserver(l => l.getEntries().forEach(fn)).observe({ type, buffered: true }); } catch (_) { /* другой браузер */ } };
  watch('long-animation-frame', e => log('long frame', { at: r(e.startTime), ms: r(e.duration), scripts: e.scripts.slice(0, 4).map(s => `${s.invoker} ${s.sourceFunctionName || ''} ${(s.sourceURL || '').split('/').pop().split('?')[0]} ${r(s.duration)}`) }));
  watch('resource', e => { if (/\/(audio|art)\//.test(e.name)) log('loaded', { file: e.name.split('/').pop().split('?')[0], ms: r(e.duration) }); });

  // ---------- Итог ----------
  const NAMES = { update: 'расчёт', draw: 'рисование', rest: 'подписи и фон', tick: 'музыка и таймеры', late: 'браузер занят' };
  const list = () => { const from = Math.max(0, n - N); return Array.from({ length: n - from }, (_, k) => (from + k) % N); };
  // Период экрана, рывки (кадр дольше двух с половиной периодов) и отрезки, где кадров заметно меньше
  function summary() {
    const ix = list(), ms = (k, i) => cols[k][i] / UNIT, raws = ix.map(i => ms('raw', i)).filter(v => v > 0).sort((a, b) => a - b);
    if (raws.length < 60) return null;
    const at = q => raws[Math.min(raws.length - 1, Math.floor(raws.length * q))], period = at(0.1), total = raws.reduce((a, b) => a + b, 0), long = Math.max(period * 2.5, 30);
    const bad = [];
    ix.forEach((i, k) => {
      const raw = ms('raw', i), p = ix[k - 1];
      if (raw < long || p === undefined) return;
      // промежуток растянули прошлый кадр, таймеры после него и опоздание этого
      const own = { update: ms('update', p), draw: ms('draw', p), rest: ms('rest', p), tick: ms('tick', i), late: ms('late', i) };
      const top = Object.keys(own).sort((a, b) => own[b] - own[a])[0], cpu = own.update + own.draw + own.rest + own.tick;
      const gpu = Math.max(ms('gpu', i), ...ix.slice(k + 1, k + 4).map(j => ms('gpu', j)));
      const why = cpu > raw * 0.5 ? NAMES[top] : gpu > raw * 0.6 ? 'видеокарта' : own.late > raw * 0.5 ? NAMES.late : 'не игра: видеокарта или сам телефон';
      const s = shots.reduce((a, q) => (Math.abs(q[0] - cols.t[i]) < Math.abs(a[0] - cols.t[i]) ? q : a), shots[0] || [0]);
      const e = bad[bad.length - 1];
      const row = { t: cols.t[i], raw, why, cpu, gpu, level: s[2], balls: len(s[6]), boss: s[9] ? s[9][0] : '' };
      if (e && row.t - e.t < 1000) { e.more = (e.more || 1) + 1; if (raw > e.raw) Object.assign(e, row, { more: e.more }); } else bad.push(row);
    });
    let slow = 0, sum = 0, cnt = 0; // секунды, где кадров меньше 80 % от обычного
    for (const i of ix) { const v = ms('raw', i); if (!v) { sum = cnt = 0; continue; } sum += v; cnt++; if (sum >= 1000) { if (cnt / sum < 0.8 / period) slow++; sum = cnt = 0; } }
    const avg = k => ix.reduce((s, i) => s + ms(k, i), 0) / ix.length;
    return { minutes: total / 60000, period, fps: (raws.length / total) * 1000, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: raws[raws.length - 1], long, bad, slow, seconds: total / 1000,
      update: avg('update'), draw: avg('draw'), rest: avg('rest'), tick: avg('tick'), gpu: avg('gpu'), ix };
  }
  // Звук отстал от часов страницы — значит, на это время он прерывался: потоку звука не хватило процессора. Сравниваем
  // средние за две секунды подряд: внутри буфера часы звука идут неровно. Если же часы звука просто стоят, он не
  // прерывался, а молчал: ещё не включён или не проснулся после свёрнутой вкладки. Это считаем отдельно, и только в игре
  function gaps(from = shots) {
    const q = from.filter(s => s[14] && !/paused/.test(s[1])), mean = a => a.reduce((x, s) => x + s[14], 0) / a.length;
    const still = q.map((s, i) => i > 0 && s[0] - q[i - 1][0] < 2000 && q[i - 1][14] - s[14] > 0.9 * (s[0] - q[i - 1][0]));
    let ms = 0, at = 0, mute = 0, muteAt = 0, run = [];
    q.forEach((s, i) => {
      if (still[i] && /play/.test(s[1])) { mute += s[0] - q[i - 1][0]; muteAt = muteAt || q[i - 1][0]; }
      if (still[i] || still[i - 1] || still[i + 1] || (i && s[0] - q[i - 1][0] > 2000)) run = [];
      if (still[i] || run.push(s) < 8) return;
      const d = mean(run.slice(0, 4)) - mean(run.slice(4));
      run = run.slice(4);
      if (d > 20) { ms += d; at = at || run[0][0]; }
    });
    return { ms: r(ms), at, mute: r(mute), muteAt };
  }
  const f1 = v => v.toFixed(1).replace('.', ','), mmss = t => Math.floor(t / 60000) + ':' + String(Math.floor(t / 1000) % 60).padStart(2, '0');
  const version = () => (document.querySelector('script[src*="main.js"]')?.src.split('v=')[1] || '?');
  const WORST = b => `${mmss(b.t)} — ${r(b.raw)} мс${b.more ? ` (и ещё ${b.more - 1} рядом)` : ''}, ${b.why}; ур. ${b.level}${b.boss ? ', босс ' + b.boss : ''}, мячей ${b.balls}; процессор ${r(b.cpu)} мс${b.gpu ? `, видеокарта ${r(b.gpu)} мс` : ''}`;
  function sound() {
    const c = AK.A.ctx, g = gaps();
    return !c ? 'Звука не было' : `Звук: ${c.sampleRate} Гц, буфер ${r((c.baseLatency || 0) * 1000)} мс; ${g.ms ? `прерывался, всего на ${g.ms} мс, впервые в ${mmss(g.at)}` : 'не прерывался'}${g.mute > 1500 ? `; в игре молчал ${f1(g.mute / 1000)} с, впервые в ${mmss(g.muteAt)}` : ''}`;
  }
  function text(s) {
    const c = $('gl'), worst = s.bad.slice().sort((a, b) => b.raw - a.raw).slice(0, 8);
    return ['Brick Tide — запись игры', `${new Date().toLocaleString('ru')} · сборка ${version()}`,
      `Устройство: ${navigator.userAgent}`, `Видеокарта: ${R.gpuName || 'неизвестна'} · экран ${screen.width}×${screen.height} ×${devicePixelRatio} · холст ${c.width}×${c.height} · графика ${AK.S.graphics} (${was})`,
      '', `Записано игры: ${f1(s.minutes)} мин, ${R.pace ? 'ровный ход — кадр раз в ' + f1(R.pace) + ' мс' : 'экран ' + r(1000 / s.period) + ' Гц'}`,
      `Кадров в секунду: ${f1(s.fps)}; кадр: обычный ${f1(s.p50)} мс, 5% дольше ${f1(s.p95)}, 1% дольше ${f1(s.p99)}, самый долгий ${r(s.max)}`,
      `В среднем на кадр: расчёт ${f1(s.update)}, рисование ${f1(s.draw)}, прочее ${f1(s.rest)}, музыка ${f1(s.tick)}${s.gpu ? `, видеокарта ${f1(s.gpu)}` : ', видеокарту браузер не показывает'} мс`,
      `Рывков (кадр дольше ${r(s.long)} мс): ${s.bad.length}; медленных секунд: ${s.slow} из ${r(s.seconds)}`,
      sound(),
      ...(worst.length ? ['', 'Худшие моменты (время с открытия страницы):', ...worst.map(WORST)] : [])].join('\n');
  }

  // ---------- Файл ----------
  // Сверху — итог словами, ниже — строка base64: сжатые gzip'ом длина заголовка, заголовок JSON и столбцы кадров
  // (сначала младшие байты, потом старшие, а время — разницей с прошлым кадром: так они сжимаются лучше)
  async function file(s) {
    const battery = navigator.getBattery ? await navigator.getBattery().then(b => ({ level: b.level, charging: b.charging }), () => null) : null;
    const head = new TextEncoder().encode(JSON.stringify({ v: 1, unit: UNIT, frames: s.ix.length, cols: Object.keys(cols), times: TIMES, shot: SHOT, shots, events, settings: AK.S, build: version(), saved: r(now()),
      device: { ua: navigator.userAgent, gpu: R.gpuName, weak: R.weakGpu, timer: !!R.gpu, cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory, dpr: devicePixelRatio, screen: [screen.width, screen.height], page: [innerWidth, innerHeight], battery } }));
    const bytes = [new Uint8Array(new Uint32Array([head.length]).buffer), head];
    for (const k in cols) {
      const v = k === 't' ? s.ix.map((i, j) => cols.t[i] - (j ? cols.t[s.ix[j - 1]] : 0)) : s.ix.map(i => cols[k][i]);
      for (let b = 0; b < cols[k].BYTES_PER_ELEMENT; b++) bytes.push(Uint8Array.from(v, x => (x >>> (8 * b)) & 255));
    }
    let blob = new Blob(bytes), zip = 'raw';
    if (window.CompressionStream) { blob = await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob(); zip = 'gzip'; }
    const data = await new Promise((ok, no) => { const q = new FileReader(); q.onload = () => ok(q.result.split(',')[1]); q.onerror = no; q.readAsDataURL(blob); });
    return new File([text(s), '\n\n=== DATA ' + zip + ' ===\n', data, '\n'], name('txt'), { type: 'text/plain' });
  }
  const name = ext => { const d = new Date(), two = v => String(v).padStart(2, '0'); return `brick-tide-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.${ext}`; };

  // ---------- Видео ----------
  // Само поле, без звука и без счёта. По желанию: запись видео тоже занимает телефон, поэтому в телеметрии она отмечена
  const LONGEST = 180000; // дольше трёх минут — слишком большой файл
  const TYPE = window.MediaRecorder && $('gl').captureStream && ['video/mp4;codecs=avc1.42E01F', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find(t => MediaRecorder.isTypeSupported(t));
  let film = null, reel = null; // идёт запись; готовое видео
  function shoot() {
    const parts = [], stream = $('gl').captureStream(30), rec = new MediaRecorder(stream, { mimeType: TYPE, videoBitsPerSecond: 2.5e6 });
    rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
    const done = new Promise(ok => { rec.onstop = () => { for (const t of stream.getTracks()) t.stop(); reel = new File(parts, name(TYPE.includes('mp4') ? 'mp4' : 'webm'), { type: TYPE.split(';')[0] }); ok(); }; });
    rec.start(1000);
    log('video start', TYPE);
    film = { stop: () => { film = null; clearTimeout(timer); log('video stop'); rec.stop(); return done; } };
    const timer = setTimeout(() => film && film.stop(), LONGEST);
  }

  // ---------- Окно ----------
  const css = document.createElement('style');
  css.textContent = `
    #recorder { box-sizing: border-box; width: min(94vw, 34em); max-height: 90vh; overflow: auto; padding: 1.1em; color: #f0f9ff; background: #041429; border: 1px solid #60d9ee77; border-radius: .7em; font: 16px/1.4 system-ui, sans-serif; }
    #recorder::backdrop { background: #000a; }
    #recorder h2 { margin: 0 0 .5em; font-size: 1.25em; }
    #recorder p { margin: .4em 0; } #recorder small { color: #a9c4dd; font-size: .88em; }
    #recorder canvas { width: 100%; height: 84px; display: block; margin: .6em 0; background: #071d38; border-radius: .3em; }
    #recorder ol { margin: .4em 0; padding-left: 1.4em; font-size: .9em; } #recorder li { margin: .25em 0; }
    #recorder button { display: block; width: 100%; min-height: 48px; margin-top: .5em; font: inherit; font-weight: 650; color: #f0f9ff; background: #14294a; border: 1px solid #739ac255; border-radius: .4em; cursor: pointer; }
    #recorder button.main { background: linear-gradient(110deg, #0a6da8, #075388); border-color: #61f6ff; }
    #recordHud { position: fixed; z-index: 99; left: 0; bottom: 0; padding: 2px 6px; pointer-events: none; font: 12px/1.3 ui-monospace, monospace; color: #bfffcf; background: #000a; white-space: pre; }`;
  document.head.append(css);
  const box = document.createElement('dialog');
  box.id = 'recorder';
  box.addEventListener('keydown', e => e.stopPropagation()); // клавиши игры здесь не нужны
  document.body.append(box);
  const button = (label, fn, main) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (main) b.className = 'main'; b.addEventListener('click', () => fn(b)); return b; };
  // Самый долгий кадр на каждом отрезке: ровная полоса внизу — всё плавно, столбик — рывок
  function chart(c, s) {
    const w = c.width = c.clientWidth * 2, h = c.height = 168, x = c.getContext('2d'), k = s.ix.length / w, y = v => h - Math.min(1, v / Math.max(100, s.period * 4)) * h;
    for (let i = 0; i < w; i++) {
      let v = 0;
      for (let j = Math.floor(i * k); j < Math.max((i + 1) * k, Math.floor(i * k) + 1) && j < s.ix.length; j++) v = Math.max(v, cols.raw[s.ix[j]] / UNIT);
      x.fillStyle = v > s.long ? '#ff7d6b' : v > s.period * 1.6 ? '#ffcf77' : '#57d3a0';
      x.fillRect(i, y(v), 1, h);
    }
  }
  const save = f => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
  const size = f => (f.size < 1e6 ? r(f.size / 1024) + ' КБ' : f1(f.size / 1048576) + ' МБ');
  async function open() {
    if (film) await film.stop();
    const s = summary();
    box.replaceChildren();
    const h = document.createElement('h2'), say = html => { const p = document.createElement('p'); p.innerHTML = html; box.append(p); };
    h.textContent = 'Запись игры'; box.append(h);
    if (!s) say('Пока записывать нечего: поиграйте хотя бы несколько секунд.');
    else {
      say(`Последние ${f1(s.minutes)} мин. Кадров в секунду: <b>${f1(s.fps)}</b> (экран ${r(1000 / s.period)} Гц). Рывков: <b>${s.bad.length}</b>${s.bad.length ? `, самый долгий — ${r(s.max)} мс` : ''}. Медленных секунд: <b>${s.slow}</b>.`);
      const c = document.createElement('canvas'); box.append(c);
      if (s.bad.length) { const o = document.createElement('ol'); for (const b of s.bad.slice().sort((a, q) => q.raw - a.raw).slice(0, 4)) { const li = document.createElement('li'); li.textContent = WORST(b); o.append(li); } box.append(o); }
      box.append(button('Скачать файл', async b => {
        b.disabled = true;
        const f = await file(s);
        save(f);
        b.disabled = false; b.textContent = `Скачано: ${f.name}, ${size(f)}`;
      }, true));
      if (navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.txt', { type: 'text/plain' })] })) {
        // делиться можно только сразу после касания, поэтому файл готовим заранее
        let f = null;
        const b = button('Отправить файл…', () => { if (f) navigator.share({ files: [f], title: 'Brick Tide' }).catch(() => {}); });
        b.disabled = true; file(s).then(x => { f = x; b.disabled = false; });
        box.append(b);
      }
      box.append(button('Скопировать итог текстом', b => navigator.clipboard.writeText(text(s)).then(() => { b.textContent = 'Скопировано'; }, () => { b.textContent = 'Браузер не разрешил'; })));
      requestAnimationFrame(() => chart(c, s));
    }
    if (reel) box.append(button(`Скачать видео, ${size(reel)}`, () => save(reel), true));
    if (TYPE) box.append(button(reel ? 'Снять видео заново' : 'Снять видео поля (до 3 минут)', () => { reel = null; shoot(); box.close(); }));
    box.append(button(hud ? 'Убрать числа с экрана' : 'Показывать кадры на экране', () => { toggleHud(); box.close(); }), button('Закрыть', () => box.close()));
    say('<small>Запись идёт сама, пока открыта игра, хранится только в этой вкладке и никуда не отправляется. Видео само чуть нагружает телефон: включайте, если нужно показать, что происходит.</small>');
    if (!box.open) box.showModal();
    box.scrollTop = 0;
  }
  AK.Recorder = { open, summary, file, text, log, gaps, get video() { return film ? 'on' : reel; } };
  for (const id of ['pauseMenu', 'settings']) { const b = button('Запись игры', () => open()); b.dataset.record = ''; $(id).append(b); }

  // Числа поверх игры: кадры в секунду, худший кадр за секунду и из чего он
  let hud = null, seen = [];
  function toggleHud() {
    if (hud) { hud.remove(); hud = null; return; }
    hud = document.createElement('div'); hud.id = 'recordHud'; document.body.append(hud); seen = [];
  }
  function live(raw) {
    seen.push([raw, acc.update, acc.draw, acc.gpu]);
    if (seen.reduce((s, q) => s + q[0], 0) < 500) return;
    const sum = seen.reduce((s, q) => s + q[0], 0), top = k => r(Math.max(...seen.map(q => q[k])) * 10) / 10;
    hud.textContent = `${r((seen.length / sum) * 1000)} к/с  худший ${r(top(0))} мс\nрасчёт ${top(1)}  рисунок ${top(2)}${R.gpu ? '  видео ' + top(3) : ''}`;
    seen = [];
  }
})(window.AK);
