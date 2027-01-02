'use strict';
// Синтезированный звук на WebAudio: удары с громкостью от импульса и панорамой по X,
// ноты кирпичей из текущего аккорда музыки, реверберация. Музыку пишет AK.Music (music.js).
(function (AK) {
  const { clamp } = AK.U;
  // playing — идёт игра; menuMusic — открыто меню, и ему тоже нужна музыка
  const A = { ready: false, musicOn: true, playing: false, menuMusic: false };
  let ctx, master, sfx, reverb, noiseBuf, musicOut, dip;
  const vol = { music: 1, sfx: 1 }; // громкость из настроек, 0…1
  const SFX_GAIN = 0.85;
  const last = {};

  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

  // Звук на телефоне считает один поток, и на нагретом телефоне он не успевает — слышно заикание. Поэтому там запас в
  // буфере побольше (BUFFER, с), а частота на Android — 32 кГц, как у записей оркестра: выше 16 кГц в игре ничего нет, а
  // считать на треть меньше. На iPhone частоту не трогаем: Safari с чужой частотой хрипит.
  const BUFFER = 0.04;
  function context(AC) {
    if (typeof matchMedia !== 'function' || !matchMedia('(pointer: coarse)').matches) return new AC();
    try { return new AC({ latencyHint: BUFFER, ...(/Android/.test(navigator.userAgent) ? { sampleRate: 32000 } : null) }); } catch (_) { return new AC(); }
  }

  // Просим и тогда, когда звук будто бы идёт: после свёрнутой вкладки телефон узнаёт, что звук спит, с опозданием
  let awake = false;
  const wake = () => { if (awake) Promise.resolve(ctx.resume()).catch(() => {}); };
  A.init = function () {
    awake = true;
    if (ctx) { wake(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = context(AC);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 14; comp.ratio.value = 5;
    comp.attack.value = 0.003; comp.release.value = 0.2;
    master = ctx.createGain(); master.gain.value = SFX_GAIN * vol.sfx ** 2;
    // Компрессор — только для звуков игры: музыка идёт мимо него, иначе каждый громкий удар её бы «приседал».
    // На выходе — ограничитель на случай, когда громкий звук совпал с громким местом музыки
    const out = ctx.createDynamicsCompressor();
    out.threshold.value = -3; out.knee.value = 2; out.ratio.value = 16; out.attack.value = 0.002; out.release.value = 0.1;
    // Звон и свист игры — чуть мягче: музыка тёплая, и резкий верх на её фоне колол бы уши
    const soft = ctx.createBiquadFilter();
    soft.type = 'highshelf'; soft.frequency.value = 3500; soft.gain.value = -4;
    master.connect(soft); soft.connect(comp); comp.connect(out); out.connect(ctx.destination);
    A.ctx = ctx; A.output = out; // финальный микс — для анализатора и записи в music.html

    reverb = ctx.createConvolver();
    reverb.buffer = impulse(2.6, 3.2, 1.8);
    const rv = ctx.createGain(); rv.gain.value = 0.6;
    reverb.connect(rv); rv.connect(master);

    sfx = ctx.createGain(); sfx.gain.value = 0.9; sfx.connect(master);
    const sSend = ctx.createGain(); sSend.gain.value = 0.22; sfx.connect(sSend); sSend.connect(reverb);

    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    musicOut = ctx.createGain(); musicOut.gain.value = vol.music ** 2; dip = ctx.createGain(); musicOut.connect(dip); dip.connect(out);
    A.ready = true;
    AK.Music.init(ctx, musicOut);
  };
  // В момент t музыка приседает на долю k и за четверть секунды встаёт: звук слышно поверх неё, хотя он и не громкий
  const press = (t, k) => { dip.gain.setTargetAtTime(1 - k, t, 0.012); dip.gain.setTargetAtTime(1, t + 0.08, 0.09); };
  // Громкость музыки и звуков игры, 0…1; квадрат — чтобы ползунок шёл ровно на слух
  A.setVolume = function (music, sfxVol) {
    vol.music = music; vol.sfx = sfxVol;
    if (!ctx) return;
    musicOut.gain.setTargetAtTime(music ** 2, ctx.currentTime, 0.03);
    master.gain.setTargetAtTime(SFX_GAIN * sfxVol ** 2, ctx.currentTime, 0.03);
  };
  // Вкладку свернули: звуковой поток не должен зря тратить заряд. Будит его A.init — по касанию или клавише.
  A.sleep = () => { awake = false; if (ctx && ctx.state === 'running') ctx.suspend(); };
  // Звук нужен, а часы его стоят (так бывает после свёрнутой игры, звонка, смены наушников): будим сами, не дожидаясь
  // следующего касания; если телефон уверяет, что звук идёт, — усыпляем и будим. Зовут каждый кадр; не помогает — всё реже
  let heard = -1, look = 0, tries = 0;
  A.keep = now => {
    if (!ctx || !awake || now < look) return;
    const t = ctx.currentTime, still = t === heard;
    heard = t;
    tries = still ? tries + 1 : 0;
    look = now + 400 * 2 ** Math.min(tries, 5);
    if (still && ctx.state === 'running' && tries > 1) Promise.resolve(ctx.suspend()).then(wake, wake); else if (still) wake();
  };

  // Эхо на dur секунд; дальше keep его уже не слышно, и считать его незачем
  function impulse(dur, decay, keep) {
    const len = Math.floor(ctx.sampleRate * dur), n = Math.floor(ctx.sampleRate * keep), fade = ctx.sampleRate * 0.1;
    const b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay) * Math.min(1, (n - i) / fade);
    }
    return b;
  }

  // Выход звука: усиление (возвращается) и панорама (в g.p)
  function out(pan, bus) {
    const g = ctx.createGain();
    g.gain.value = 0;
    if (ctx.createStereoPanner) {
      const p = g.p = ctx.createStereoPanner();
      p.pan.value = clamp(pan || 0, -1, 1);
      g.connect(p); p.connect(bus || sfx);
    } else g.connect(bus || sfx);
    return g;
  }
  // Когда источник src отзвучит, отключить узлы звука от графа. Сами они висели бы в нём до сборки мусора,
  // и звуковой поток обсчитывал бы их тишину.
  function free(src, nodes) { src.onended = () => { for (const n of nodes) if (n) n.disconnect(); }; }
  function env(param, t, a, peak, d) {
    peak = Math.max(peak, 0.0002);
    param.setValueAtTime(0.0001, t);
    param.exponentialRampToValueAtTime(peak, t + a);
    param.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  // Ограничение частоты одинаковых звуков (чтобы не было «каши» при множестве контактов).
  function gate(name, gap) {
    const now = ctx.currentTime;
    if (last[name] && now - last[name] < gap) return false;
    last[name] = now;
    return true;
  }

  function tone(o) {
    const t = o.t != null ? o.t : ctx.currentTime;
    const a = o.a || 0.004, d = o.d || 0.2;
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + (o.glide || d));
    if (o.detune) osc.detune.value = o.detune;
    const g = out(o.pan, o.bus);
    let node = osc;
    if (o.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.Q.value = o.q || 0.8;
      f.frequency.setValueAtTime(o.lp, t);
      if (o.lp2) f.frequency.exponentialRampToValueAtTime(o.lp2, t + a + d);
      osc.connect(f); node = f;
    }
    node.connect(g);
    env(g.gain, t, a, o.vol, d);
    osc.start(t); osc.stop(t + a + d + 0.05);
    free(osc, [osc, node, g, g.p]);
  }

  function noise(o) {
    const t = o.t != null ? o.t : ctx.currentTime;
    const a = o.a || 0.002, d = o.d || 0.1;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf; src.loop = true;
    src.playbackRate.value = o.rate || 1;
    const f = ctx.createBiquadFilter();
    f.type = o.ft || 'bandpass'; f.Q.value = o.q || 1;
    f.frequency.setValueAtTime(o.f || 2000, t);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + a + d);
    const g = out(o.pan, o.bus);
    src.connect(f); f.connect(g);
    env(g.gain, t, a, o.vol, d);
    src.start(t, Math.random() * 1.5); src.stop(t + a + d + 0.05);
    free(src, [src, f, g, g.p]);
  }

  // FM-колокольчик
  function bell(f, vol, pan, dur, ratio, index, t) {
    t = t != null ? t : ctx.currentTime;
    const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain();
    car.frequency.value = f; mod.frequency.value = f * ratio;
    mg.gain.setValueAtTime(f * index, t);
    mg.gain.exponentialRampToValueAtTime(f * 0.05 + 0.01, t + dur * 0.6);
    mod.connect(mg); mg.connect(car.frequency);
    const g = out(pan);
    car.connect(g);
    env(g.gain, t, 0.002, vol, dur);
    car.start(t); mod.start(t); car.stop(t + dur + 0.1); mod.stop(t + dur + 0.1);
    free(car, [car, mod, mg, g, g.p]);
  }

  // Металл: набор негармонических обертонов
  function metal(f, vol, pan, dur, t) {
    const parts = [[1, 1], [2.76, 0.6], [5.4, 0.4], [8.93, 0.25], [13.34, 0.12]];
    for (const [r, a] of parts) tone({ t, f: f * r, d: dur / Math.sqrt(r), vol: vol * a, pan, type: 'sine' });
  }

  // Нота кирпича — тон аккорда, который сейчас играет музыка
  A.note = idx => mtof(AK.Music.brickNote(idx));

  // ---- Звуковые события ----
  A.paddle = (p, pan) => {
    if (!A.ready || !gate('paddle', 0.03)) return;
    const v = clamp(p / 900, 0.15, 1);
    tone({ f: 160, f2: 70, d: 0.14, vol: 0.55 * v, pan, glide: 0.1 });
    tone({ f: 420, f2: 260, d: 0.06, vol: 0.18 * v, pan, type: 'triangle' });
    noise({ f: 1800, q: 1.2, d: 0.03, vol: 0.25 * v, pan });
  };
  A.wall = (p, pan) => {
    if (!A.ready || !gate('wall', 0.025)) return;
    const v = clamp(p / 900, 0.1, 1);
    noise({ f: 3200, q: 2, d: 0.035, vol: 0.28 * v, pan, ft: 'bandpass' });
    tone({ f: 980, f2: 700, d: 0.04, vol: 0.08 * v, pan, type: 'triangle' });
  };
  // left — сколько ударов ещё выдержит: камень хрустит, перед последним — дольше и ниже
  A.brick = (note, p, pan, left = 2) => {
    if (!A.ready || !gate('brick', 0.02)) return;
    const v = clamp(p / 800, 0.25, 1), t = ctx.currentTime;
    //bell(A.note(note), 0.22 * v, pan, 0.45, 3.5, 1.6);
    //noise({ f: 2500, q: 3, d: 0.025, vol: 0.12 * v, pan });
    // глухой стук, как у ракетки, но чуть выше, короче и суше — «деревянный»
    tone({ f: 185, f2: 82, d: 0.11, vol: 0.5 * v, pan, glide: 0.08 });
    tone({ f: 520, f2: 330, d: 0.045, vol: 0.14 * v, pan, type: 'triangle' });
    noise({ f: 1400, q: 1.4, d: 0.025, vol: 0.22 * v, pan });
    // хруст: трещина бежит рывками — несколько коротких сухих щелчков, каждый ниже прошлого
    for (let i = 0, n = left > 1 ? 2 : 4, at = 0.02; i < n; i++, at += 0.018 + Math.random() * 0.022)
      noise({ t: t + at, f: (left > 1 ? 950 : 780) * (1 - 0.13 * i) * (0.85 + 0.3 * Math.random()), q: 2.2, d: 0.018 + 0.012 * Math.random(), vol: 0.34 * v * (1 - 0.15 * i), pan });
  };
  A.brickBreak = (note, p, pan, big) => {
    if (!A.ready || !gate('break', 0.015)) return;
    const v = clamp(p / 800, 0.35, 1);
    //bell(A.note(note), 0.26 * v, pan, 0.8, 2.0, 2.4);
    //bell(A.note(note + 2), 0.1 * v, pan, 0.6, 3.01, 1.2);
    //noise({ f: 2600, f2: 900, q: 0.9, d: big ? 0.35 : 0.2, vol: 0.32 * v, pan });
    //noise({ f: 6000, q: 0.7, d: 0.08, vol: 0.12 * v, pan, ft: 'highpass' });
    // тот же стук, а под ним — глухой осыпающийся шорох: шум без верхов, гаснущий вниз
    tone({ f: 175, f2: 66, d: 0.14, vol: 0.55 * v, pan, glide: 0.1 });
    tone({ f: 480, f2: 280, d: 0.05, vol: 0.14 * v, pan, type: 'triangle' });
    noise({ f: 1400, q: 1.2, d: 0.03, vol: 0.22 * v, pan });
    noise({ ft: 'lowpass', f: 1100, f2: 220, q: 0.7, a: 0.008, d: big ? 0.22 : 0.14, vol: 0.16 * v, pan });
  };
  // Стекло: звон — россыпь коротких высоких колокольчиков и шорох осколков
  A.glass = (p, pan) => {
    if (!A.ready || !gate('glass', 0.03)) return;
    const v = clamp(p / 800, 0.35, 1), t = ctx.currentTime;
    for (let i = 0; i < 4; i++) bell(2300 + Math.random() * 2600, 0.035 * v, pan, 0.22 + Math.random() * 0.2, 2.76, 0.6, t + i * 0.018 + Math.random() * 0.01);
    noise({ ft: 'highpass', f: 4500, q: 0.7, d: 0.12, vol: 0.14 * v, pan });
    noise({ f: 2500, q: 1.5, d: 0.03, vol: 0.12 * v, pan });
  };
  // Живой кирпич зарастил трещину: два мягких тона вверх по аккорду
  A.heal = pan => {
    if (!A.ready || !gate('heal', 0.1)) return;
    const t = ctx.currentTime;
    tone({ f: A.note(3), d: 0.18, vol: 0.05, pan, type: 'triangle' });
    tone({ t: t + 0.07, f: A.note(5), d: 0.26, vol: 0.05, pan, type: 'triangle' });
  };
  // Кристалл разбит: переливчатое арпеджио по тонам аккорда
  A.chime = pan => {
    if (!A.ready || !gate('chime', 0.08)) return;
    const t = ctx.currentTime;
    [0, 2, 4, 7, 9].forEach((s, i) => bell(A.note(6 + s), 0.07, pan, 0.6, 3.5, 1.1, t + i * 0.045));
  };
  // Колокол или звезда головоломки: долгая чистая нота, semi полутонов от мажорной тоники, родственной тональности
  // песни; не та нота — глухой удар
  A.ring = (semi, pan, good) => {
    if (!A.ready || !gate('ring', 0.05)) return;
    const f = mtof(AK.Music.majorRoot() + semi);
    if (good) { bell(f, 0.2, pan, 1.9, 2.01, 1.3); bell(f * 2, 0.06, pan, 1.1, 3.5, 0.9); }
    else { bell(f * 0.5, 0.16, pan, 0.7, 1.41, 3); bell(f * 0.53, 0.12, pan, 0.6, 1.41, 3); }
  };
  // Мяч задел лампу на стене: тихий стеклянный звон в тон музыке; dark — в темноте она от этого ещё и загорается
  A.lamp = (pan, dark) => {
    if (!A.ready || !gate('lamp', 0.12)) return;
    const f = A.note(5);
    bell(f, dark ? 0.09 : 0.05, pan, dark ? 1.3 : 0.6, 2.01, 0.7);
    if (!dark) return;
    noise({ f: 260, f2: 900, q: 0.6, a: 0.09, d: 0.4, vol: 0.13, ft: 'lowpass', pan });
    bell(f * 1.5, 0.05, pan, 1.1, 2.01, 0.6, ctx.currentTime + 0.12);
  };
  // Свет гаснет: лампы одна за другой оседают вниз
  A.dusk = () => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    [0, 0.22, 0.46].forEach((d, i) => tone({ t: t + d, f: 330 * 0.75 ** i, f2: 120 * 0.8 ** i, glide: 0.5, a: 0.02, d: 0.6, vol: 0.09, type: 'triangle', lp: 900, pan: (i - 1) * 0.5 }));
    noise({ t: t + 0.1, f: 420, f2: 90, q: 0.6, a: 0.1, d: 1.1, vol: 0.09, ft: 'lowpass' });
  };
  // Нашивка легла на место: мягкий хлопок ткани и три тихих низких колокольчика вверх; grand — новая ракетка, аккорд полнее
  A.patch = grand => {
    if (!A.ready || !gate('patch', 0.05)) return;
    const t = ctx.currentTime + 0.02, root = AK.Music.majorRoot() - 12;
    noise({ t, f: 320, q: 0.7, d: 0.09, vol: 0.2, ft: 'lowpass' });
    tone({ t, f: 130, f2: 70, glide: 0.08, d: 0.12, vol: 0.16 });
    (grand ? [0, 7, 12, 16, 19] : [0, 7, 12]).forEach((n, i) => bell(mtof(root + 12 + n), 0.075, 0, 0.9, 2, 0.5, t + 0.05 + i * 0.085));
  };
  // Песенка в награду: [полутон, долей]. Обе — народные достояния: Jingle Bells (1857) и Twinkle, Twinkle (XVIII век).
  const TUNES = {
    jingle: [[4, 1], [4, 1], [4, 2], [4, 1], [4, 1], [4, 2], [4, 1], [7, 1], [0, 1], [2, 1], [4, 4]],
    twinkle: [[0, 1], [0, 1], [7, 1], [7, 1], [9, 1], [9, 1], [7, 2], [5, 1], [5, 1], [4, 1], [4, 1], [2, 1], [2, 1], [0, 3]],
  };
  A.tune = (name, beat) => {
    if (!A.ready) return;
    let t = ctx.currentTime + 0.25;
    const root = AK.Music.majorRoot();
    for (const [semi, n] of TUNES[name]) {
      const f = mtof(root + 12 + semi);
      bell(f, 0.15, 0, 0.5 + 0.5 * n, 2.01, 1.2, t); bell(f / 2, 0.07, 0, 0.6 + 0.4 * n, 1, 0.8, t);
      t += n * beat;
    }
  };
  // Мяч отразился в зеркале: короткий стеклянный блик
  A.glint = pan => {
    if (!A.ready || !gate('glint', 0.03)) return;
    bell(A.note(13), 0.075, pan, 0.5, 5.2, 0.8);
  };
  // Рыбка проглотила мяч: глухой «бульк» вниз и пузырёк вверх
  A.gulp = pan => {
    if (!A.ready || !gate('gulp', 0.08)) return;
    const t = ctx.currentTime;
    tone({ f: 420, f2: 150, d: 0.14, glide: 0.12, vol: 0.22, pan });
    tone({ t: t + 0.06, f: 520, f2: 1250, d: 0.07, glide: 0.06, vol: 0.08, pan, type: 'triangle' });
  };
  // Рыбка выплюнула мяч: «пфф» — шум, взлетающий вверх, и тон за ним
  A.spit = pan => {
    if (!A.ready || !gate('spit', 0.08)) return;
    noise({ f: 900, f2: 2600, q: 1.1, a: 0.005, d: 0.09, vol: 0.2, pan });
    tone({ f: 260, f2: 820, d: 0.1, glide: 0.09, vol: 0.14, pan, type: 'triangle' });
  };
  // Рыбка пустила струю: короткий свист воды; пузырь: надувается; прыжок: взмах вверх
  A.jet = pan => {
    if (!A.ready || !gate('jet', 0.08)) return;
    noise({ f: 1800, f2: 4200, q: 1.4, a: 0.006, d: 0.16, vol: 0.2, pan });
    tone({ f: 700, f2: 1500, d: 0.1, glide: 0.1, vol: 0.05, pan, type: 'triangle' });
  };
  A.blow = pan => {
    if (!A.ready || !gate('blow', 0.1)) return;
    tone({ f: 240, f2: 620, d: 0.3, glide: 0.28, vol: 0.12, pan });
    tone({ t: ctx.currentTime + 0.2, f: 760, f2: 1500, d: 0.08, glide: 0.06, vol: 0.05, pan, type: 'triangle' });
  };
  A.leap = pan => {
    if (!A.ready || !gate('leap', 0.15)) return;
    noise({ f: 500, f2: 2600, q: 0.9, a: 0.08, d: 0.34, vol: 0.13, pan });
    tone({ f: 300, f2: 900, d: 0.26, glide: 0.24, vol: 0.09, pan, type: 'triangle' });
  };
  // Рыбка отбила мяч хвостом: мокрый шлепок — хлопок шума и глухой удар — и пузырёк вверх
  A.slap = pan => {
    if (!A.ready || !gate('slap', 0.08)) return;
    const t = ctx.currentTime;
    noise({ f: 1700, f2: 600, q: 0.8, a: 0.002, d: 0.07, vol: 0.3, pan });
    tone({ f: 190, f2: 70, d: 0.1, glide: 0.08, vol: 0.24, pan });
    tone({ t: t + 0.04, f: 600, f2: 1400, d: 0.06, glide: 0.05, vol: 0.06, pan, type: 'triangle' });
  };
  A.steel = (p, pan) => {
    if (!A.ready || !gate('steel', 0.04)) return;
    const v = clamp(p / 800, 0.2, 1);
    // гудит низко и долго, как рельс, — с хрустом камня не спутать; без верхов, чтобы не резало уши
    metal(300 + Math.random() * 20, 0.17 * v, pan, 1.1);
    noise({ f: 2100, q: 2.5, d: 0.016, vol: 0.14 * v, pan });
  };
  // Запущенный заряд: щелчок замка, вой, забирающийся вверх, и тиканье всё чаще; d — секунд до взрыва
  A.arm = (d, pan) => {
    if (!A.ready || !gate('arm', 0.04)) return;
    const t = ctx.currentTime;
    metal(900, 0.1, pan, 0.25);
    tone({ f: 150, f2: 950, a: d * 0.7, d: d * 0.3, glide: d, vol: 0.13, pan, type: 'sawtooth', lp: 700, lp2: 4200 });
    noise({ f: 5200, f2: 7800, q: 1.4, a: d * 0.5, d: d * 0.5, vol: 0.12, pan });
    for (let x = 0, gap = 0.17; x < d - 0.02 && d > 0.2; x += gap, gap = Math.max(0.035, gap * 0.8)) tone({ t: t + x, f: 1500 + 900 * x / d, a: 0.001, d: 0.025, vol: 0.14, pan, type: 'square' });
  };
  A.explode = pan => {
    if (!A.ready || !gate('boom', 0.05)) return;
    noise({ ft: 'lowpass', f: 2400, f2: 70, q: 0.6, a: 0.004, d: 0.9, vol: 0.9, pan });
    tone({ f: 90, f2: 28, d: 0.5, vol: 0.7, pan, glide: 0.45 });
    noise({ f: 900, f2: 200, q: 0.8, d: 0.25, vol: 0.35, pan, rate: 0.5 });
  };
  // Всплеск: шлепок шума, гаснущий вниз, шипение брызг и пара пузырей, чья высота растёт.
  // s — сила, 0…1: мяч влетает в воду с 0.6, осколок — слабее.
  A.splash = (s, pan) => {
    if (!A.ready || !gate('splash', 0.05)) return;
    const v = clamp(s, 0.1, 1), t = ctx.currentTime;
    noise({ f: 1500, f2: 420, q: 0.9, a: 0.004, d: 0.1 + 0.16 * v, vol: 0.24 * v, pan });
    noise({ ft: 'highpass', f: 5200, q: 0.7, d: 0.05 + 0.1 * v, vol: 0.07 * v, pan });
    for (let i = 0, n = 1 + Math.round(v * 2); i < n; i++) {
      const f = 380 + Math.random() * 420;
      tone({ t: t + 0.02 + Math.random() * 0.1, f, f2: f * (2 + Math.random()), glide: 0.05, d: 0.06, vol: 0.05 * v, pan });
    }
  };
  // Вода выкипает от взрыва — шипение пара
  A.steam = pan => {
    if (!A.ready || !gate('steam', 0.2)) return;
    noise({ ft: 'highpass', f: 2600, f2: 5200, q: 0.5, a: 0.08, d: 0.8, vol: 0.06, pan });
  };
  // Вода уходит с поля: бульканье — пузыри всё ниже и реже — и глухой шум воронки
  A.drain = () => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    noise({ t, ft: 'lowpass', f: 700, f2: 160, q: 1.2, a: 0.25, d: 1.8, vol: 0.12 });
    for (let i = 0; i < 9; i++) {
      const at = t + 0.1 + i * 0.13 + Math.random() * 0.08, f = 320 - i * 22 + Math.random() * 60;
      tone({ t: at, f, f2: f * 1.8, glide: 0.07, d: 0.08, vol: 0.06 * (1 - i / 12), pan: (Math.random() - 0.5) * 0.6 });
    }
  };
  A.power = pan => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    [0, 2, 4, 7].forEach((s, i) =>
      tone({ t: t + i * 0.06, f: A.note(5 + s), d: 0.22, vol: 0.16, pan, type: 'square', lp: 3000 }));
  };
  // Пойманный осколок: короткий колокольчик; серия поимок поднимается по тонам текущего аккорда
  A.shard = (n, pan) => {
    if (!A.ready || !gate('shard', 0.035)) return;
    bell(A.note(4 + Math.min(n - 1, 9)), 0.11, pan, 0.3, 4.0, 0.9);
    noise({ f: 7000, q: 1.5, d: 0.02, vol: 0.05, pan, ft: 'highpass' });
  };
  // Пойманный самородок: глухой «тук» о ракетку и звонкое «дзинь» на две ноты вверх; серия поднимает их по аккорду
  A.nugget = (n, pan) => {
    if (!A.ready || !gate('nugget', 0.03)) return;
    const t = ctx.currentTime, k = Math.min(n - 1, 7);
    tone({ f: 300, f2: 170, glide: 0.05, d: 0.06, vol: 0.12, pan, type: 'triangle' });
    bell(A.note(6 + k), 0.09, pan, 0.35, 5.0, 1.0, t + 0.015);
    bell(A.note(8 + k), 0.08, pan, 0.45, 5.0, 1.0, t + 0.075);
  };
  // Гул магнита ракетки — один непрерывный голос, создаётся при первом включении. Шум без высоты тона, чтобы
  // не спорить с музыкой; громкость, окраска и дрожание плавно следуют за силой магнита k (0…1).
  let hum = null;
  A.magnet = (k, pan) => {
    if (!A.ready || (!hum && k < 0.01)) return;
    if (!hum) {
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), trem = ctx.createGain();
      const lfo = ctx.createOscillator(), depth = ctx.createGain(), sub = ctx.createOscillator(), sg = ctx.createGain();
      src.buffer = noiseBuf; src.loop = true;
      f.type = 'bandpass'; f.Q.value = 5; f.frequency.value = 300;
      lfo.frequency.value = 9; depth.gain.value = 0.35; trem.gain.value = 0.65;
      lfo.connect(depth); depth.connect(trem.gain);
      sub.frequency.value = 48; sg.gain.value = 0.25;
      const g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      g.gain.value = 0;
      src.connect(f); f.connect(trem); sub.connect(sg); sg.connect(trem); trem.connect(g);
      if (p) { g.connect(p); p.connect(sfx); } else g.connect(sfx);
      src.start(); lfo.start(); sub.start();
      hum = { g, f, p, k: 0, pan: 0 };
    }
    k = A.playing && k >= 0.01 ? k : 0;
    pan = clamp(pan || 0, -1, 1);
    // параметры трогаем, только когда что-то заметно изменилось, и обязательно — при выключении
    if (Math.abs(k - hum.k) < 0.01 && Math.abs(pan - hum.pan) < 0.05 && (k > 0 || hum.k === 0)) return;
    hum.k = k; hum.pan = pan;
    const t = ctx.currentTime;
    hum.g.gain.setTargetAtTime(0.09 * k, t, 0.03);
    hum.f.frequency.setTargetAtTime(220 + 700 * k, t, 0.05);
    if (hum.p) hum.p.pan.setTargetAtTime(pan, t, 0.05);
  };
  A.laser = pan => {
    if (!A.ready || !gate('laser', 0.05)) return;
    tone({ f: 1500, f2: 260, d: 0.13, vol: 0.12, pan, type: 'square', lp: 4000, glide: 0.12 });
  };
  // ---- Боссы ----
  // Рёв при рождении: две расстроенные пилы ползут вниз под гул шума
  A.bossRoar = pan => {
    if (!A.ready || !gate('roar', 0.5)) return;
    tone({ f: 92, f2: 46, glide: 1.1, a: 0.08, d: 1.2, vol: 0.3, type: 'sawtooth', lp: 900, lp2: 160, pan });
    tone({ f: 97, f2: 49, glide: 1.1, a: 0.08, d: 1.2, vol: 0.22, type: 'sawtooth', lp: 700, lp2: 140, pan });
    noise({ ft: 'lowpass', f: 600, f2: 120, q: 0.8, a: 0.1, d: 1.2, vol: 0.24, pan, rate: 0.4 });
  };
  // Пике: свист, падающий сверху вниз, под нарастающий гул
  A.bossDive = pan => {
    if (!A.ready || !gate('dive', 1)) return;
    noise({ f: 2400, f2: 260, q: 2.5, a: 0.5, d: 0.7, vol: 0.16, pan });
    tone({ f: 180, f2: 70, glide: 1.1, a: 0.4, d: 0.8, vol: 0.14, type: 'sawtooth', lp: 900, lp2: 200, pan });
  };
  // Взгляд Горгоны: гудящий луч длиной dur — две расстроенные низкие пилы и тонкий писк
  A.gaze = (pan, dur) => {
    if (!A.ready || !gate('gaze', 0.5)) return;
    tone({ f: 82, a: 0.08, d: dur, vol: 0.12, type: 'sawtooth', lp: 1400, pan });
    tone({ f: 83.5, a: 0.08, d: dur, vol: 0.1, type: 'square', lp: 900, pan });
    tone({ f: 2640, f2: 2200, glide: dur, a: 0.1, d: dur, vol: 0.025, pan });
  };
  // Ракетка каменеет: глухой удар и хруст
  A.petrify = pan => {
    if (!A.ready || !gate('petrify', 0.3)) return;
    tone({ f: 90, f2: 40, glide: 0.3, d: 0.4, vol: 0.3, pan });
    noise({ ft: 'lowpass', f: 900, f2: 200, q: 0.8, d: 0.45, vol: 0.3, pan });
    noise({ f: 3500, q: 2, d: 0.25, vol: 0.08, pan, rate: 0.5 });
  };
  // Камень осыпается: дробь мелких щелчков
  A.crumble = pan => {
    if (!A.ready || !gate('crumble', 0.3)) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 9; i++) noise({ t: t + i * 0.035 + Math.random() * 0.02, f: 1800 + Math.random() * 2500, q: 3, d: 0.04, vol: 0.09, pan });
    noise({ ft: 'lowpass', f: 600, d: 0.3, vol: 0.12, pan });
  };
  // Заряд перед выстрелом: нарастающий свист длиной dur
  A.bossCharge = (pan, dur) => {
    if (!A.ready || !gate('charge', 0.2)) return;
    tone({ f: 220, f2: 880, glide: dur, a: dur * 0.85, d: 0.12, vol: 0.06, type: 'triangle', pan });
    noise({ f: 800, f2: 4000, q: 4, a: dur * 0.9, d: 0.08, vol: 0.04, pan });
  };
  // Выстрел: огонь — выдох с гулом, споры — бульканье вверх, разряд — визг молнии
  A.bossShot = (kind, pan) => {
    if (!A.ready || !gate('bshot', 0.04)) return;
    const t = ctx.currentTime;
    if (kind === 'fire') {
      noise({ ft: 'lowpass', f: 1800, f2: 300, q: 0.7, a: 0.01, d: 0.35, vol: 0.3, pan });
      tone({ f: 140, f2: 60, d: 0.25, vol: 0.22, pan });
    } else if (kind === 'fry') { // стайка мальков: булькающий щебет
      for (let i = 0; i < 4; i++) { const f = 900 + ((i * 7) % 5) * 180; tone({ t: t + i * 0.045, f, f2: f * 1.5, glide: 0.05, d: 0.07, vol: 0.05, type: 'triangle', pan }); }
      noise({ f: 900, f2: 300, q: 1.2, d: 0.22, vol: 0.14, pan });
    } else if (kind === 'ink') { // чавкнула воронка
      tone({ f: 260, f2: 70, glide: 0.16, d: 0.2, vol: 0.2, pan });
      noise({ ft: 'lowpass', f: 900, f2: 200, q: 2, d: 0.2, vol: 0.2, pan });
    } else if (kind === 'ball') { // пушка: удар в грудь и раскат
      tone({ f: 120, f2: 38, glide: 0.12, d: 0.4, vol: 0.34, pan });
      noise({ ft: 'lowpass', f: 1500, f2: 180, q: 0.6, a: 0.002, d: 0.4, vol: 0.32, pan });
      noise({ f: 3200, q: 0.7, d: 0.05, vol: 0.12, pan });
    } else if (kind === 'feather') { // взмах и россыпь стекла
      noise({ f: 700, f2: 2600, q: 0.8, a: 0.08, d: 0.3, vol: 0.14, pan });
      for (let i = 0; i < 4; i++) bell(1200 + i * 310, 0.028, pan, 0.5, 2.4, 1.2, t + i * 0.05);
    } else if (kind === 'rock') { // камни срываются с короны
      for (let i = 0; i < 3; i++) noise({ t: t + i * 0.07, ft: 'lowpass', f: 700 - i * 120, f2: 160, q: 1.4, d: 0.18, vol: 0.22, pan });
      tone({ f: 85, f2: 50, d: 0.3, vol: 0.16, pan });
    } else if (kind === 'spore') {
      for (let i = 0; i < 3; i++) { const f = 480 + i * 170; tone({ t: t + i * 0.05, f, f2: f * 1.6, glide: 0.06, d: 0.09, vol: 0.06, pan }); }
    } else {
      tone({ f: 1900, f2: 300, glide: 0.18, d: 0.2, vol: 0.08, type: 'sawtooth', lp: 3500, pan });
      noise({ f: 3000, q: 1, d: 0.05, vol: 0.08, pan });
    }
  };
  // Снаряд попал в ракетку: электрический треск
  A.zap = pan => {
    if (!A.ready || !gate('zap', 0.1)) return;
    tone({ f: 110, d: 0.45, vol: 0.13, type: 'square', lp: 2500, lp2: 400, pan });
    tone({ f: 117, d: 0.45, vol: 0.1, type: 'sawtooth', lp: 2000, lp2: 300, pan });
    noise({ f: 4200, q: 0.8, d: 0.35, vol: 0.12, pan });
  };
  // Снаряд сбит мячом или лазером
  A.pop = pan => {
    if (!A.ready || !gate('pop', 0.03)) return;
    tone({ f: 900, f2: 1800, glide: 0.05, d: 0.08, vol: 0.09, pan, type: 'triangle' });
    noise({ f: 6000, q: 1, d: 0.03, vol: 0.06, pan, ft: 'highpass' });
  };
  // Удар в сердце босса: металлический звон и стон
  A.bossHurt = pan => {
    if (!A.ready || !gate('bhurt', 0.08)) return;
    metal(330, 0.13, pan, 0.9);
    tone({ f: 150, f2: 95, glide: 0.4, d: 0.5, vol: 0.17, type: 'sawtooth', lp: 700, pan });
  };
  // Босс ослаб: тон сползает вниз, и два удара сердца
  A.bossFaint = pan => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    tone({ f: 440, f2: 165, glide: 0.7, a: 0.02, d: 0.8, vol: 0.1, type: 'sawtooth', lp: 1500, lp2: 300, pan });
    for (const d of [0.25, 0.47, 1.05, 1.27]) tone({ t: t + d, f: 72, f2: 44, glide: 0.08, d: 0.2, vol: 0.34, pan });
    for (let i = 0; i < 3; i++) bell(660 * (1 + i * 0.25), 0.05, pan, 0.7, 2, 1.2, t + 0.9 + i * 0.09);
  };
  // Удильщик щёлкнул зубами, Колосс поймал мяч, бросил его
  A.chomp = pan => {
    if (!A.ready || !gate('chomp', 0.1)) return;
    noise({ f: 2600, q: 1.5, d: 0.04, vol: 0.24, pan });
    metal(520, 0.05, pan, 0.25);
    tone({ f: 170, f2: 70, glide: 0.1, d: 0.2, vol: 0.24, pan });
  };
  A.grab = pan => {
    if (!A.ready || !gate('grab', 0.1)) return;
    noise({ ft: 'lowpass', f: 900, f2: 250, q: 1.3, d: 0.14, vol: 0.26, pan });
    tone({ f: 110, f2: 75, d: 0.18, vol: 0.2, pan });
  };
  A.throwBall = pan => {
    if (!A.ready || !gate('throw', 0.1)) return;
    noise({ f: 500, f2: 2200, q: 0.9, a: 0.03, d: 0.24, vol: 0.2, pan });
    tone({ f: 190, f2: 420, glide: 0.12, d: 0.16, vol: 0.08, type: 'triangle', pan });
  };
  // Кулак заносится dur секунд: камень скрежещет и гудит всё выше
  A.fist = (pan, dur) => {
    if (!A.ready || !gate('fist', 0.2)) return;
    tone({ f: 52, f2: 118, glide: dur, a: dur * 0.8, d: 0.15, vol: 0.2, type: 'sawtooth', lp: 260, lp2: 700, pan });
    noise({ ft: 'lowpass', f: 240, f2: 700, q: 3, a: dur * 0.8, d: 0.12, vol: 0.16, pan });
  };
  // Удар кулака по воде: низкий удар, столб брызг
  A.slam = pan => {
    if (!A.ready || !gate('slam', 0.1)) return;
    const t = ctx.currentTime;
    tone({ f: 95, f2: 28, glide: 0.25, d: 0.7, vol: 0.42, pan });
    noise({ ft: 'lowpass', f: 2600, f2: 200, q: 0.6, a: 0.004, d: 0.75, vol: 0.38, pan });
    noise({ t: t + 0.12, f: 3400, f2: 1200, q: 0.5, a: 0.1, d: 0.8, vol: 0.12, pan });
  };
  // Наутилус: захлопнулся, стукнулся раковиной о стену, чернила расплылись
  A.shellHide = pan => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    noise({ f: 1300, f2: 400, q: 2, d: 0.16, vol: 0.2, pan });
    tone({ t: t + 0.14, f: 220, f2: 160, d: 0.12, vol: 0.22, type: 'triangle', pan });
    for (let i = 0; i < 7; i++) tone({ t: t + 0.25 + i * 0.07, f: 130 + i * 24, d: 0.06, vol: 0.09, type: 'triangle', lp: 900, pan }); // разгоняется
  };
  A.shellBounce = pan => {
    if (!A.ready || !gate('shell', 0.06)) return;
    tone({ f: 330, f2: 210, glide: 0.06, d: 0.16, vol: 0.2, type: 'triangle', pan });
    bell(780, 0.07, pan, 0.7, 1.41, 1.6);
    noise({ ft: 'lowpass', f: 900, q: 1, d: 0.06, vol: 0.16, pan });
  };
  A.blot = pan => {
    if (!A.ready || !gate('blot', 0.06)) return;
    noise({ ft: 'lowpass', f: 1200, f2: 140, q: 1.6, a: 0.01, d: 0.5, vol: 0.26, pan });
    tone({ f: 150, f2: 60, d: 0.35, vol: 0.14, pan });
  };
  // Галеон тает до призрака — вздох и хор вверх, возвращается — вниз, с ударом
  A.ghostGo = pan => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    for (const [i, f] of [220, 277, 330, 415].entries()) tone({ t: t + i * 0.06, f, f2: f * 1.06, a: 0.25, d: 0.9, vol: 0.045, type: 'triangle', detune: i * 5, pan });
    noise({ f: 500, f2: 2400, q: 1.6, a: 0.3, d: 0.7, vol: 0.1, pan });
  };
  A.ghostBack = pan => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    for (const [i, f] of [415, 330, 247].entries()) tone({ t: t + i * 0.05, f, f2: f * 0.75, a: 0.08, d: 0.5, vol: 0.05, type: 'triangle', pan });
    noise({ f: 2400, f2: 400, q: 1.6, a: 0.05, d: 0.45, vol: 0.1, pan });
    tone({ t: t + 0.4, f: 90, f2: 55, d: 0.3, vol: 0.22, pan });
  };
  // Феникс сгорел — пламя опадает, звенит пепел; возродился — пламя взмывает, фанфара
  A.phoenixAsh = pan => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    noise({ ft: 'lowpass', f: 3200, f2: 180, q: 0.7, a: 0.02, d: 1.5, vol: 0.3, pan });
    tone({ f: 620, f2: 150, glide: 0.9, d: 1, vol: 0.12, type: 'sawtooth', lp: 1800, lp2: 300, pan });
    for (let i = 0; i < 6; i++) bell(1900 - i * 210, 0.04, pan, 0.8, 2.76, 1.5, t + 0.3 + i * 0.12);
  };
  A.phoenixRise = pan => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    noise({ f: 300, f2: 3600, q: 0.7, a: 0.5, d: 0.7, vol: 0.26, pan });
    for (const [i, f] of [262, 330, 392, 523, 659].entries()) { tone({ t: t + i * 0.09, f, a: 0.02, d: 0.9 - i * 0.08, vol: 0.08, type: 'sawtooth', lp: 2600, lp2: 700, pan }); bell(f * 2, 0.04, pan, 1, 2, 1.2, t + i * 0.09); }
  };
  // Солнце целится dur секунд — тиканье всё чаще и растущий тон; бьёт лучом
  A.sunAim = (pan, dur) => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    tone({ f: 330, f2: 990, glide: dur, a: dur * 0.85, d: 0.12, vol: 0.055, type: 'triangle', pan });
    for (let i = 0, u = 0; i < 12 && u < 0.97; i++, u += 0.17 * (1 - u * 0.75)) noise({ t: t + u * dur, f: 4200, q: 6, d: 0.03, vol: 0.13, pan });
  };
  A.sunBeam = (pan, dur) => {
    if (!A.ready) return;
    for (const [f, v] of [[110, 0.16], [165, 0.11], [221, 0.09], [331, 0.05]]) tone({ f, f2: f * 0.97, a: 0.03, d: dur, vol: v, type: 'sawtooth', lp: 2400, lp2: 500, pan });
    noise({ ft: 'highpass', f: 2600, q: 0.6, a: 0.03, d: dur, vol: 0.1, pan });
    tone({ f: 70, f2: 40, d: 0.5, vol: 0.3, pan });
  };
  // ---- Машины (gear.js) ----
  // Лава булькает и шкворчит
  A.lava = pan => {
    if (!A.ready || !gate('lava', 0.13)) return;
    const f = 70 + Math.random() * 60;
    tone({ f, f2: f * 2.1, a: 0.02, d: 0.13, vol: 0.13, pan });
    noise({ ft: 'lowpass', f: 700, f2: 240, q: 0.8, a: 0.03, d: 0.26, vol: 0.12, pan });
  };
  A.forgeBreak = pan => {
    if (!A.ready) return;
    noise({ ft: 'lowpass', f: 2200, f2: 90, q: 0.7, d: 1.1, vol: 0.55, pan });
    tone({ f: 130, f2: 38, d: 0.7, vol: 0.4, pan });
    metal(170, 0.12, pan, 0.8);
    noise({ ft: 'highpass', f: 3200, q: 0.5, a: 0.1, d: 1.3, vol: 0.09, pan });
  };
  // Мяч загорелся
  A.ignite = pan => {
    if (!A.ready || !gate('ignite', 0.12)) return;
    noise({ f: 500, f2: 2600, q: 0.8, a: 0.04, d: 0.4, vol: 0.3, pan });
    tone({ f: 160, f2: 420, d: 0.22, vol: 0.12, type: 'sawtooth', lp: 1400, pan });
  };
  // Пресс накаляется dur секунд; шток вылетает; плита бьёт в ряд; крайний кирпич — о стену
  A.pressHeat = (pan, dur) => {
    if (!A.ready || !gate('pressHeat', 0.3)) return;
    tone({ f: 90, f2: 240, glide: dur, a: dur * 0.7, d: 0.35, vol: 0.06, type: 'sawtooth', lp: 500, lp2: 1500, pan });
  };
  A.pressGo = pan => {
    if (!A.ready) return;
    noise({ ft: 'highpass', f: 1500, f2: 4200, q: 0.7, a: 0.01, d: 0.3, vol: 0.2, pan });
    tone({ f: 110, f2: 200, d: 0.22, vol: 0.12, type: 'square', lp: 700, pan });
  };
  A.pressHit = pan => {
    if (!A.ready) return;
    tone({ f: 96, f2: 40, d: 0.26, vol: 0.42, pan });
    metal(240, 0.13, pan, 0.4);
    noise({ ft: 'lowpass', f: 1200, f2: 200, d: 0.16, vol: 0.3, pan });
  };
  A.crush = pan => {
    if (!A.ready || !gate('crush', 0.05)) return;
    noise({ ft: 'lowpass', f: 2800, f2: 300, q: 0.8, d: 0.35, vol: 0.45, pan });
    tone({ f: 150, f2: 52, d: 0.24, vol: 0.32, pan });
    bell(A.note(9), 0.09, pan, 0.5, 2.0, 1.3);
  };
  // Принтер строчит dur секунд; кирпич готов; сломан
  A.printer = (pan, dur) => {
    if (!A.ready || !gate('printer', 0.2)) return;
    const t = ctx.currentTime, n = Math.round(dur * 22);
    for (let i = 0; i < n; i++) tone({ t: t + (i / n) * dur, f: 1150 + 340 * (i % 3) + i * 14, d: 0.022, vol: 0.026, type: 'square', lp: 3600, pan });
  };
  A.printed = pan => {
    if (!A.ready || !gate('printed', 0.05)) return;
    bell(A.note(6), 0.07, pan, 0.35, 3.0, 0.8);
    tone({ f: 180, f2: 110, d: 0.07, vol: 0.14, pan });
  };
  A.makerDie = pan => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    tone({ f: 1500, f2: 70, glide: 0.8, d: 0.9, vol: 0.13, type: 'square', lp: 3000, lp2: 300, pan });
    noise({ ft: 'lowpass', f: 2600, f2: 120, d: 0.7, vol: 0.4, pan });
    for (let i = 0; i < 6; i++) bell(A.note(12 - i * 2), 0.06, pan, 0.5, 2.4, 1.2, t + 0.08 + i * 0.07);
  };
  // Мяч скользнул в ствол; выстрел
  A.cannonIn = pan => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    metal(330, 0.09, pan, 0.35);
    for (let i = 0; i < 3; i++) tone({ t: t + 0.08 + i * 0.09, f: 220 * 1.26 ** i, d: 0.09, vol: 0.1, type: 'triangle', pan });
  };
  A.cannonFire = pan => {
    if (!A.ready) return;
    noise({ ft: 'lowpass', f: 4200, f2: 120, q: 0.7, d: 0.6, vol: 0.7, pan });
    tone({ f: 170, f2: 34, d: 0.5, vol: 0.55, pan });
    noise({ ft: 'highpass', f: 2400, q: 0.6, d: 0.16, vol: 0.2, pan });
  };
  // Вентилятор: мяч влетел в струю; порыв на dur секунд
  A.whoosh = (pan, hard) => {
    if (!A.ready || !gate('whoosh', 0.12)) return;
    noise({ f: hard ? 700 : 480, f2: hard ? 2600 : 1300, q: 1.1, a: 0.07, d: 0.26, vol: hard ? 0.26 : 0.15, pan });
  };
  A.gust = (pan, dur) => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    tone({ f: 90, f2: 330, glide: 0.6, a: 0.2, d: dur, vol: 0.09, type: 'sawtooth', lp: 900, lp2: 400, pan });
    noise({ f: 260, f2: 1500, q: 0.9, a: 0.35, d: dur * 0.8, vol: 0.4, pan });
    noise({ t: t + 0.4, ft: 'highpass', f: 2600, f2: 1400, q: 0.5, a: 0.3, d: dur * 0.7, vol: 0.07, pan });
  };
  // Бампер: упругий «бом» и колокольчик, n-й — выше; молния от заряженного мяча; джекпот
  A.bump = (pan, n = 1) => {
    if (!A.ready || !gate('bump', 0.04)) return;
    tone({ f: 330, f2: 95, d: 0.16, glide: 0.1, vol: 0.42, pan });
    bell(A.note(5 + 2 * n), 0.17, pan, 0.5, 2.0, 1.6);
    noise({ f: 2400, q: 1.4, d: 0.04, vol: 0.2, pan });
  };
  A.volt = (pan, n = 1) => {
    if (!A.ready || !gate('volt', 0.05)) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 3 + n; i++) noise({ t: t + i * 0.032, f: 3000 + 1500 * Math.random(), q: 2.2, d: 0.035, vol: 0.24, pan });
    tone({ f: 1500, f2: 180, d: 0.2, glide: 0.16, vol: 0.11, type: 'sawtooth', lp: 4200, pan });
  };
  A.jackpot = pan => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 12; i++) bell(A.note(5 + [0, 2, 4, 7][i % 4] + 2 * (i >> 2)), 0.12, pan, 0.45, 2.0, 1.5, t + i * 0.055);
    tone({ f: 110, f2: 55, d: 0.5, vol: 0.4, pan });
  };
  // Удар краем ракетки (flow.js): короткий чистый звон на ноте музыки и свист заострённого мяча
  A.edge = pan => {
    if (!A.ready || !gate('edge', 0.05)) return;
    const t = ctx.currentTime;
    bell(A.note(7), 0.15, pan, 0.6, 2.0, 1.1); bell(A.note(11), 0.1, pan, 0.7, 2.0, 0.8, t + 0.05);
    tone({ f: 260, f2: 620, glide: 0.12, d: 0.16, vol: 0.14, type: 'triangle', pan });
    noise({ f: 900, f2: 2200, q: 1.4, a: 0.02, d: 0.16, vol: 0.1, pan });
  };
  // ---- События моря (events.js) ----
  // Молния: сперва тихий треск там, куда она ударит, потом удар и раскат, который уходит вниз
  A.crackle = pan => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 9; i++) noise({ t: t + i * 0.1 * (1 - i * 0.03), f: 1100 + 900 * Math.random(), q: 3, d: 0.03, vol: 0.05 + 0.012 * i, pan });
    tone({ f: 70, f2: 150, glide: 0.9, a: 0.5, d: 0.45, vol: 0.09, type: 'sawtooth', lp: 420, pan });
  };
  A.thunder = pan => {
    if (!A.ready || !gate('thunder', 0.1)) return;
    const t = ctx.currentTime;
    noise({ f: 2100, f2: 500, q: 0.6, d: 0.12, vol: 0.5, pan });
    noise({ t: t + 0.02, ft: 'lowpass', f: 700, f2: 70, q: 0.7, a: 0.01, d: 1.5, vol: 0.75, pan: (pan || 0) * 0.5 });
    noise({ t: t + 0.32, ft: 'lowpass', f: 260, f2: 60, q: 0.7, a: 0.16, d: 1.1, vol: 0.4, pan: -(pan || 0) * 0.3 });
    tone({ f: 120, f2: 34, d: 0.6, vol: 0.5, pan });
  };
  // Сундук едет на цепи: звенья перебирает ворот
  A.chain = pan => {
    if (!A.ready || !gate('chain', 0.3)) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 9; i++) { metal(210 + 30 * (i % 3), 0.05, pan, 0.16, t + i * 0.13); noise({ t: t + i * 0.13, f: 1300, q: 2, d: 0.03, vol: 0.09, pan }); }
  };
  // Прилив: вал накатывает и шипит пеной
  A.tide = pan => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    noise({ ft: 'lowpass', f: 160, f2: 560, q: 0.6, a: 1.3, d: 2.4, vol: 0.5, pan });
    noise({ t: t + 1, f: 500, f2: 900, q: 1.1, a: 0.9, d: 1.8, vol: 0.1, pan });
    tone({ f: 55, f2: 82, glide: 1.6, a: 0.8, d: 2, vol: 0.2, pan });
  };
  // Море выносит кирпичи: шорох волны и бульканье вверх
  A.wash = pan => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    noise({ ft: 'lowpass', f: 260, f2: 1100, q: 0.6, a: 0.5, d: 1.1, vol: 0.34, pan });
    for (let i = 0; i < 8; i++) tone({ t: t + 0.1 + i * 0.12, f: 190 + 45 * i, f2: 330 + 70 * i, glide: 0.07, d: 0.09, vol: 0.09, pan });
  };
  // Кит поёт: два протяжных стона, второй выше, — и фонтан
  A.whale = pan => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    for (const [at, f, f2, d] of [[0, 150, 230, 1.1], [1, 240, 165, 1.4]]) for (const [m, v] of [[1, 0.2], [1.005, 0.12], [2, 0.05]])
      tone({ t: t + at, f: f * m, f2: f2 * m, glide: d * 0.8, a: 0.28, d, vol: v, type: m === 2 ? 'sine' : 'triangle', lp: 900, pan });
  };
  A.spout = (pan, dur) => {
    if (!A.ready) return;
    tone({ f: 80, f2: 45, d: 0.4, vol: 0.4, pan });
    noise({ ft: 'lowpass', f: 320, f2: 760, q: 0.6, a: 0.12, d: dur, vol: 0.42, pan });
    noise({ f: 950, f2: 600, q: 1.1, a: 0.25, d: dur * 0.9, vol: 0.09, pan });
  };
  // ---- Тарелка и монстры (ufo.js) ----
  // Пространство закручивается — низкий гул нарастает и ползёт вверх, потом глухой хлопок, и из воронки выходит она
  // ---------- «Эхо» (echo.js): всё низкое и мягкое, с настоящим отзвуком ----------
  // Удар в темноте: глухой «пум» и два отзвука тише и дальше
  A.echo = (pan, v = 1) => {
    if (!A.ready || !gate('echo', 0.09)) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 3; i++) tone({ t: t + i * 0.21, f: 236 - 14 * i, f2: 168 - 10 * i, a: 0.006 + 0.012 * i, d: 0.3, vol: 0.11 * v * 0.42 ** i, pan: pan * (i % 2 ? -0.7 : 1), lp: 900 - 220 * i });
  };
  // Гонг № n: медленно раскрывается и долго гаснет
  A.gong = (n, pan) => {
    if (!A.ready) return;
    const f = [98, 130.8, 164.8, 196][n % 4], t = ctx.currentTime;
    for (const [m, v, d, a] of [[1, 0.2, 3.4, 0.01], [1.007, 0.12, 3, 0.01], [1.48, 0.07, 2.4, 0.09], [2.02, 0.075, 2.1, 0.16], [2.74, 0.04, 1.6, 0.24], [3.96, 0.016, 1.1, 0.3]]) tone({ t, f: f * m, f2: f * m * 0.992, a, d, vol: v, pan });
    noise({ ft: 'lowpass', f: 420, f2: 160, q: 0.6, a: 0.005, d: 0.25, vol: 0.14, pan });
    for (let i = 1; i < 3; i++) tone({ t: t + 0.34 * i, f, a: 0.05, d: 1.4, vol: 0.06 / i, pan: -pan * 0.8 });
  };
  // Цель отзывается на звук: сердце — терцией, кристалл — выше и чище
  A.reply = (heart, pan, v) => {
    if (!A.ready || !gate('reply', 0.05)) return;
    const t = ctx.currentTime;
    (heart ? [329.6, 415.3] : [523.3, 659.3]).forEach((f, i) => { tone({ t: t + i * 0.1, f, a: 0.02, d: 0.75, vol: 0.07 * v, pan }); tone({ t: t + i * 0.1 + 0.26, f, a: 0.03, d: 0.6, vol: 0.022 * v, pan: -pan }); });
  };
  // Песня кита: два протяжных стона с дрожью и отзвуками по сторонам
  A.whaleSong = pan => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    for (const [at, f, f2, g, d, v] of [[0, 92, 208, 0.9, 0.9, 0.17], [1.05, 214, 126, 0.8, 1.2, 0.13], [1.5, 164, 311, 0.7, 0.9, 0.06]])
      for (const [lag, side, k] of [[0, pan, 1], [0.4, -0.7, 0.34], [0.8, 0.7, 0.15]]) {
        tone({ t: t + at + lag, f, f2, glide: g, a: 0.28, d, vol: v * k, type: 'triangle', lp: 700, pan: side });
        if (k === 1) tone({ t: t + at, f: f * 2.01, f2: f2 * 2.01, glide: g, a: 0.35, d: d * 0.8, vol: v * 0.22, lp: 1100, pan: side });
      }
  };
  // ---------- «Морская кавалерия» (cavalry.js) ----------
  // Всё — низко и мягко: выстрелов много, звонкие быстро утомили бы
  A.shot = (light, pan) => { // light — частые выстрелы парада: короче и тише
    if (!A.ready || !gate('shot', 0.05)) return;
    if (light) { tone({ f: 380, f2: 190, glide: 0.06, d: 0.07, vol: 0.055, type: 'triangle', lp: 1300, pan }); return; }
    tone({ f: 330, f2: 92, glide: 0.13, d: 0.19, vol: 0.13, type: 'triangle', lp: 1200, pan });
    tone({ f: 104, f2: 58, glide: 0.12, d: 0.17, vol: 0.12, pan });
    noise({ ft: 'lowpass', f: 760, f2: 200, q: 0.7, a: 0.002, d: 0.1, vol: 0.07, pan });
  };
  A.lance = (pearl, pan) => {
    if (!A.ready || !gate('lance' + pearl, 0.04)) return;
    if (pearl) { bell(392, 0.07, pan, 0.7, 1.5, 0.7); return; }
    noise({ ft: 'bandpass', f: 700, f2: 280, q: 1.4, a: 0.03, d: 0.2, vol: 0.13, pan });
    tone({ f: 250, f2: 110, glide: 0.2, d: 0.2, vol: 0.06, type: 'triangle', lp: 900, pan });
  };
  // Барабан, когда музыка выключена: доля k (0…3), четвёртая — двойной удар
  A.drum = k => {
    if (!A.ready) return;
    const t = ctx.currentTime, hit = (at, f, v) => { tone({ t: t + at, f, f2: f * 0.55, glide: 0.1, d: 0.24, vol: v, pan: 0 }); noise({ t: t + at, ft: 'lowpass', f: 480, f2: 140, q: 0.6, d: 0.06, vol: v * 0.45, pan: 0 }); };
    hit(0, k === 0 ? 96 : k === 3 ? 132 : 112, k === 0 || k === 3 ? 0.2 : 0.12);
    if (k === 3) hit(0.14, 132, 0.12);
  };
  A.rear = () => { if (A.ready) for (const [i, f] of [196, 233].entries()) tone({ t: ctx.currentTime + i * 0.05, f, f2: f * 1.12, glide: 0.2, a: 0.03, d: 0.2, vol: 0.035, type: 'triangle', lp: 1000 }); };
  // Всадник срывается в атаку: короткое ржание
  A.neigh = pan => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 6; i++) tone({ t: t + i * 0.065, f: 520 - i * 38, f2: 420 - i * 34, glide: 0.05, a: 0.01, d: 0.07, vol: 0.065, type: 'triangle', lp: 1500, pan });
  };
  // Всадник в пузыре: булькнуло, и нота звучащего аккорда
  A.freed = (n, pan) => {
    if (!A.ready || !gate('freed', 0.03)) return;
    tone({ f: 170, f2: 480, glide: 0.12, d: 0.14, vol: 0.13, pan });
    bell(A.note(n % 6) / 2, 0.07, pan, 0.5, 2, 0.5);
  };
  A.sting = pan => { if (A.ready && gate('sting', 0.04)) tone({ f: 300, f2: 190, glide: 0.08, d: 0.12, vol: 0.12, type: 'triangle', lp: 1300, pan }); };
  A.clang = pan => { if (A.ready && gate('clang', 0.06)) { tone({ f: 262, d: 0.18, vol: 0.09, type: 'triangle', lp: 1400, pan }); bell(311, 0.05, pan, 0.3, 1.41, 0.8); } };
  A.net = pan => { if (A.ready && gate('net', 0.05)) { tone({ f: 230, f2: 128, glide: 0.12, d: 0.2, vol: 0.13, type: 'triangle', lp: 900, pan }); tone({ f: 118, f2: 92, glide: 0.1, d: 0.16, vol: 0.08, pan }); } };
  A.pearl = pan => { if (!A.ready) return; const t = ctx.currentTime; tone({ f: 200, f2: 420, glide: 0.14, d: 0.2, vol: 0.14, pan }); [330, 415, 494].forEach((f, i) => bell(f, 0.06, pan, 0.6, 2, 0.5, t + i * 0.05)); };
  A.swell = pan => { if (A.ready) tone({ f: 120, f2: 330, glide: 0.75, a: 0.05, d: 0.75, vol: 0.12, type: 'sawtooth', lp: 620, pan }); };
  A.burst = pan => { if (!A.ready) return; tone({ f: 150, f2: 48, glide: 0.25, d: 0.4, vol: 0.28, pan }); noise({ ft: 'lowpass', f: 1400, f2: 200, q: 0.6, d: 0.28, vol: 0.24, pan }); };
  A.bubble = pan => { if (A.ready) for (const [i, f] of [180, 240, 320].entries()) tone({ t: ctx.currentTime + i * 0.09, f, f2: f * 1.5, glide: 0.18, a: 0.04, d: 0.24, vol: 0.08, pan }); };
  A.unbubble = pan => { if (!A.ready) return; tone({ f: 620, f2: 130, glide: 0.16, d: 0.22, vol: 0.18, pan }); noise({ ft: 'bandpass', f: 1500, f2: 420, q: 0.8, d: 0.2, vol: 0.14, pan }); };
  // Барабан смолк: гул сползает вниз
  A.hush = () => { if (!A.ready) return; tone({ f: 190, f2: 62, glide: 0.8, d: 0.9, vol: 0.2, type: 'triangle', lp: 700 }); noise({ ft: 'lowpass', f: 500, f2: 120, q: 0.6, a: 0.02, d: 0.6, vol: 0.12 }); };
  // Рожок объявляет выход n: короткий сигнал из трёх нот, каждый раз выше
  A.horn = n => {
    if (!A.ready) return;
    const t = ctx.currentTime, up = [1, 1.122, 1.189, 1.335][n % 4];
    [[0, 146.8, 0.16], [0.17, 220, 0.16], [0.34, 293.7, 0.55]].forEach(([at, f, d]) => { for (const m of [1, 1.004]) tone({ t: t + at, f: f * up * m, a: 0.03, d, vol: 0.075, type: 'sawtooth', lp: 900, lp2: 500 }); });
  };
  A.ufoCome = pan => {
    if (!A.ready) return;
    const t = ctx.currentTime, open = t + 0.6;
    tone({ f: 52, f2: 118, glide: 0.6, a: 0.5, d: 0.35, vol: 0.2, pan });
    for (const m of [1, 1.014]) tone({ f: 120 * m, f2: 390 * m, glide: 0.6, a: 0.5, d: 0.2, vol: 0.05, type: 'triangle', lp: 900, pan });
    noise({ ft: 'lowpass', f: 180, f2: 900, q: 0.8, a: 0.52, d: 0.2, vol: 0.16, pan });
    tone({ t: open, f: 170, f2: 46, d: 0.5, vol: 0.26, pan });
    for (let i = 0; i < 5; i++) tone({ t: open + 0.1 + i * 0.17, f: i % 2 ? 415 : 554, f2: i % 2 ? 554 : 415, d: 0.19, vol: 0.055 - 0.006 * i, type: 'triangle', lp: 1500, pan });
  };
  // Висит и гудит; k — быстрее, когда улетает
  A.ufoHum = (pan, k) => {
    if (!A.ready || !gate('ufoHum', 0.3)) return;
    tone({ f: 215 * k, f2: 268 * k, a: 0.12, d: 0.24, vol: 0.036, type: 'triangle', pan });
    tone({ f: 268 * k, f2: 215 * k, a: 0.12, d: 0.24, vol: 0.036, type: 'triangle', pan, t: ctx.currentTime + 0.25 });
  };
  A.ufoShield = pan => {
    if (!A.ready || !gate('ufoShield', 0.06)) return;
    tone({ f: 1250, f2: 520, d: 0.28, vol: 0.11, type: 'triangle', pan });
    bell(990, 0.07, pan, 0.6, 1.5, 2.2);
  };
  // Щит сбит: двигатель захлёбывается
  A.ufoHurt = pan => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 4; i++) tone({ t: t + i * 0.13, f: 420 - i * 60, f2: 210 - i * 24, d: 0.16, vol: 0.09 - 0.012 * i, type: 'sawtooth', lp: 1100, pan });
    noise({ ft: 'lowpass', f: 700, f2: 180, q: 0.8, d: 0.5, vol: 0.14, pan });
  };
  // Воронка затягивает её обратно: звук сползает вниз и схлопывается
  A.ufoGo = pan => {
    if (!A.ready) return;
    const t = ctx.currentTime, shut = t + 0.75;
    for (const m of [1, 1.014]) tone({ f: 470 * m, f2: 92 * m, glide: 0.75, a: 0.2, d: 0.6, vol: 0.06, type: 'triangle', lp: 1100, pan });
    noise({ ft: 'lowpass', f: 240, f2: 820, q: 0.8, a: 0.65, d: 0.15, vol: 0.16, pan });
    tone({ t: shut, f: 128, f2: 42, d: 0.45, vol: 0.28, pan });
  };
  // Подбитая: воющее падение
  A.ufoDown = pan => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    tone({ f: 1050, f2: 95, glide: 1.5, d: 1.6, vol: 0.15, type: 'sawtooth', lp: 2400, lp2: 500, pan });
    for (let i = 0; i < 7; i++) tone({ t: t + i * 0.2, f: 900 - i * 100, f2: 640 - i * 78, d: 0.17, vol: 0.07, type: 'square', lp: 1900, pan });
  };
  // Голос монстра: у каждого свой
  const VOICE = { jelly: [430, 690, 'sine'], urchin: [165, 270, 'triangle'], trilo: [760, 1130, 'triangle'] };
  A.mobOut = (pan, type) => {
    if (!A.ready) return;
    const [a, b, w] = VOICE[type], t = ctx.currentTime;
    tone({ f: a, f2: b, d: 0.16, vol: 0.09, type: w, lp: 2200, pan });
    tone({ t: t + 0.15, f: b, f2: a * 1.1, d: 0.2, vol: 0.08, type: w, lp: 2200, pan });
  };
  A.mobHit = pan => {
    if (!A.ready || !gate('mobHit', 0.05)) return;
    tone({ f: 420, f2: 180, d: 0.12, vol: 0.18, type: 'triangle', pan });
    noise({ f: 1700, q: 1.2, d: 0.05, vol: 0.16, pan });
  };
  A.mobDie = (pan, type) => {
    if (!A.ready || !gate('mobDie', 0.04)) return;
    const [a, b, w] = VOICE[type];
    tone({ f: b * 1.25, f2: a * 0.4, d: 0.32, vol: 0.13, type: w, lp: 2600, lp2: 600, pan });
    noise({ ft: 'lowpass', f: 1500, f2: 200, q: 1.4, d: 0.2, vol: 0.34, pan });
    bell(A.note(8), 0.1, pan, 0.6, 2.0, 1.4);
  };
  // Медуза вытянула самородок (n-й: всё выше) или бонус; отдаёт тарелке — звякает в стекле
  A.mobSip = (pan, n = 1) => {
    if (!A.ready || !gate('mobSip', 0.05)) return;
    const t = ctx.currentTime;
    tone({ f: 210 + n * 26, f2: 620 + n * 60, d: 0.17, glide: 0.15, vol: 0.12, pan });
    noise({ f: 900, f2: 2400, q: 2.4, a: 0.03, d: 0.12, vol: 0.07, pan });
    bell(A.note(7 + n), 0.07, pan, 0.4, 3.1, 1.1, t + 0.13);
  };
  A.mobGive = (pan, n = 1) => {
    if (!A.ready || !gate('mobGive', 0.05)) return;
    bell(1500 + (n % 8) * 130, 0.06, pan, 0.3, 2.76, 1);
    tone({ f: 500, f2: 980, d: 0.1, glide: 0.09, vol: 0.05, pan, type: 'triangle' });
  };
  // Ёж раскаляется: писк всё выше и чаще; бомба падает со свистом; отбита — звонкий удар и взлёт
  A.bombHeat = (pan, k) => {
    if (!A.ready || !gate('bombHeat', 0.06)) return;
    tone({ f: 520 + 620 * k, d: 0.06, vol: 0.05 + 0.05 * k, type: 'square', lp: 2600, pan });
  };
  A.bombDrop = pan => {
    if (!A.ready) return;
    tone({ f: 190, f2: 70, d: 0.18, glide: 0.14, vol: 0.3, pan });
    tone({ f: 1500, f2: 420, d: 1.25, glide: 1.2, a: 0.08, vol: 0.05, type: 'triangle', pan });
  };
  A.bombKick = pan => {
    if (!A.ready || !gate('bombKick', 0.05)) return;
    tone({ f: 210, f2: 90, d: 0.14, vol: 0.4, pan });
    bell(880, 0.12, pan, 0.5, 2.4, 1.8);
    tone({ f: 380, f2: 1700, d: 0.4, glide: 0.36, vol: 0.07, type: 'sawtooth', lp: 2800, pan });
  };
  // Панцирник сел на кирпич: щелчок пластин и гул поля
  A.guardOn = pan => {
    if (!A.ready || !gate('guardOn', 0.1)) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 4; i++) noise({ t: t + i * 0.045, f: 2600 + i * 350, q: 5, d: 0.03, vol: 0.2, pan });
    tone({ t: t + 0.16, f: 240, f2: 360, d: 0.35, a: 0.04, vol: 0.1, type: 'triangle', pan });
  };
  // Босс повержен: взрыв, долгий гаснущий рёв и рассыпающиеся колокольчики
  A.bossDie = () => {
    if (!A.ready) return;
    AK.Music.event('bossdie');
    const t = ctx.currentTime;
    noise({ t, ft: 'lowpass', f: 3000, f2: 60, q: 0.6, a: 0.005, d: 1.6, vol: 0.9 });
    tone({ t, f: 120, f2: 30, glide: 1.6, d: 1.8, vol: 0.45, type: 'sawtooth', lp: 1200, lp2: 120 });
    for (let i = 0; i < 10; i++) bell(A.note(2 + ((i * 3) % 12)), 0.11, (Math.random() - 0.5) * 1.4, 1.2, 2.0, 1.6, t + 0.25 + i * 0.11);
  };
  A.launch = pan => {
    if (!A.ready) return;
    noise({ f: 600, f2: 3000, q: 1.5, a: 0.05, d: 0.18, vol: 0.18, pan });
    tone({ f: 300, f2: 600, d: 0.12, vol: 0.12, pan, type: 'triangle' });
  };
  // Присоски: мяч прилип — мокрый шлепок вниз; отпустили — чпок вверх
  A.stick = pan => {
    if (!A.ready || !gate('stick', 0.06)) return;
    noise({ f: 1100, f2: 380, q: 1.2, a: 0.004, d: 0.09, vol: 0.2, pan });
    tone({ f: 330, f2: 130, d: 0.14, glide: 0.1, vol: 0.2, pan });
  };
  A.unstick = pan => {
    if (!A.ready) return;
    tone({ f: 170, f2: 720, d: 0.09, glide: 0.07, vol: 0.24, pan });
    tone({ t: ctx.currentTime + 0.05, f: 520, f2: 1150, d: 0.07, glide: 0.05, vol: 0.1, pan });
    noise({ f: 700, f2: 2400, q: 1.6, a: 0.004, d: 0.1, vol: 0.12, pan });
  };
  A.lose = () => {
    if (!A.ready) return;
    tone({ f: 440, f2: 90, d: 1.0, vol: 0.3, type: 'sawtooth', lp: 1800, lp2: 200, glide: 0.95 });
    tone({ f: 445, f2: 92, d: 1.0, vol: 0.2, type: 'sawtooth', lp: 1800, lp2: 200, glide: 0.95 });
    noise({ ft: 'lowpass', f: 900, f2: 60, d: 0.8, vol: 0.3 });
    AK.Music.event('lose');
  };
  A.clear = () => {
    if (!A.ready) return;
    AK.Music.event('clear');
    const t = ctx.currentTime;
    [0, 2, 4, 5, 7, 9, 10].forEach((s, i) => bell(A.note(s + 3), 0.18, (i - 3) / 4, 1.4, 2.0, 1.4, t + i * 0.09));
  };
  A.start = () => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    [0, 4, 7].forEach((s, i) => tone({ t: t + i * 0.08, f: mtof(57 + s), d: 0.5, vol: 0.15, type: 'triangle' }));
  };

  // ---- Жеода ----
  // Камень: глухой удар и пара отскочивших крошек; чем меньше кусок, тем выше
  A.rock = (pan, note) => {
    if (!A.ready || !gate('rock', 0.03)) return;
    const t = ctx.currentTime, k = 1 + ((note || 0) % 5) * 0.06;
    tone({ f: 170 * k, f2: 62, glide: 0.09, d: 0.15, vol: 0.46, pan });
    tone({ f: 430 * k, f2: 250, d: 0.05, vol: 0.12, type: 'triangle', pan });
    noise({ ft: 'lowpass', f: 1300, f2: 300, q: 0.8, d: 0.09, vol: 0.28, pan });
    for (let i = 0; i < 3; i++) noise({ t: t + 0.07 + i * 0.05 + Math.random() * 0.04, f: 900 + Math.random() * 700, q: 3, d: 0.025, vol: 0.09, pan: pan + (Math.random() - 0.5) * 0.3 });
  };
  // Кристалл поёт, как бокал: нота из аккорда музыки, без резкого верха
  const goblet = (f, vol, pan, d, t) => { tone({ t, f, a: 0.012, d, vol, pan }); tone({ t, f: f * 2.01, a: 0.008, d: d * 0.6, vol: vol * 0.3, pan }); tone({ t, f: f * 0.5, a: 0.01, d: d * 0.5, vol: vol * 0.35, pan }); };
  A.quartz = (pan, note) => {
    if (!A.ready || !gate('quartz', 0.03)) return;
    goblet(A.note(3 + (note || 0) % 7), 0.17, pan, 1.1);
    noise({ f: 1500, q: 1.4, d: 0.025, vol: 0.16, pan });
  };
  A.quartzBreak = (pan, note) => {
    if (!A.ready || !gate('quartzBreak', 0.03)) return;
    const t = ctx.currentTime, n = 3 + (note || 0) % 7;
    [0, 2, 4, 6].forEach((s, i) => goblet(A.note(n + s), 0.13 - i * 0.015, pan + (i - 1.5) * 0.12, 1.3, t + i * 0.07));
    noise({ ft: 'lowpass', f: 2600, f2: 500, q: 0.7, a: 0.004, d: 0.22, vol: 0.2, pan });
    tone({ f: 190, f2: 80, glide: 0.09, d: 0.13, vol: 0.32, pan });
  };
  // Мяч по золоту: тёплый гонг
  A.gold = (pan, n) => {
    if (!A.ready || !gate('gold', 0.05)) return;
    bell(A.note(2 + (n || 0)), 0.17, pan, 1.9, 1.41, 0.7);
    tone({ f: A.note(2 + (n || 0)) / 2, a: 0.01, d: 1.4, vol: 0.12, pan });
  };
  // Глыба скрипит на последней опоре
  A.creak = pan => {
    if (!A.ready || !gate('creak', 0.25)) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 5; i++) { const f = 74 + Math.random() * 40; tone({ t: t + i * 0.09 + Math.random() * 0.03, f, f2: f * 1.35, glide: 0.08, a: 0.012, d: 0.09, vol: 0.13, type: 'sawtooth', lp: 520, pan }); }
    noise({ ft: 'lowpass', f: 420, f2: 160, a: 0.12, d: 0.5, vol: 0.2, pan });
  };
  // Обвал: треск, низкий гул и камни вдогонку
  A.rockFall = (pan, big) => {
    if (!A.ready || !gate('rockFall', 0.08)) return;
    const t = ctx.currentTime, v = 0.55 + 0.45 * big;
    noise({ ft: 'lowpass', f: 2200, f2: 120, q: 0.7, d: 0.5, vol: 0.42 * v, pan });
    tone({ f: 105, f2: 30, glide: 0.5, d: 0.9, vol: 0.4 * v, pan });
    noise({ ft: 'lowpass', f: 260, f2: 90, a: 0.15, d: 1.1, vol: 0.4 * v, pan });
    for (let i = 0; i < 4 + 5 * big; i++) { const at = 0.1 + Math.random() * 0.6; tone({ t: t + at, f: 130 + Math.random() * 90, f2: 60, glide: 0.06, d: 0.09, vol: 0.16 * v, pan: pan + (Math.random() - 0.5) * 0.5 }); noise({ t: t + at, f: 700 + Math.random() * 700, q: 2, d: 0.04, vol: 0.12 * v, pan }); }
  };
  // Глыбу разбили на лету: сухой треск и поющая россыпь
  A.shatter = (pan, big) => {
    if (!A.ready || !gate('shatter', 0.05)) return;
    const t = ctx.currentTime;
    A.rockFall(pan, big);
    noise({ f: 1700, f2: 700, q: 0.8, d: 0.16, vol: 0.4, pan });
    [0, 3, 1, 5, 7].forEach((s, i) => goblet(A.note(5 + s), 0.08, pan + (Math.random() - 0.5) * 0.6, 0.9, t + 0.04 + i * 0.06));
  };
  // Глыба ушла в море
  A.plunge = (pan, big) => {
    if (!A.ready || !gate('plunge', 0.08)) return;
    const t = ctx.currentTime, v = 0.55 + 0.45 * big;
    tone({ f: 88, f2: 26, glide: 0.35, d: 1.0, vol: 0.44 * v, pan });
    noise({ ft: 'lowpass', f: 2300, f2: 160, q: 0.6, a: 0.006, d: 1.0, vol: 0.4 * v, pan });
    noise({ t: t + 0.18, ft: 'lowpass', f: 1500, f2: 500, q: 0.6, a: 0.16, d: 1.2, vol: 0.14 * v, pan });
    for (let i = 0; i < 6; i++) { const f = 130 + Math.random() * 170; tone({ t: t + 0.5 + i * 0.1 + Math.random() * 0.06, f, f2: f * 1.8, a: 0.01, d: 0.09, vol: 0.06, pan }); }
  };
  // Сердце в камне: тук-тук, громче с каждым проломом
  A.heart = (pan, free) => {
    if (!A.ready) return;
    const t = ctx.currentTime, v = 0.2 + 0.2 * free;
    [[0, 1], [0.21, 0.62]].forEach(([at, k]) => { tone({ t: t + at, f: 74, f2: 40, glide: 0.09, a: 0.008, d: 0.2, vol: v * k, pan }); tone({ t: t + at, f: 148, f2: 82, glide: 0.07, d: 0.09, vol: 0.18 * v * k, type: 'triangle', pan }); });
  };
  // Сюрпризы (geode-tricks.js). Всё низкое и мягкое: резкий верх режет ухо
  // Бульканье в глубине камня: кто-то дышит, или копится вода
  A.gurgle = pan => {
    if (!A.ready || !gate('gurgle', 0.15)) return;
    const t = ctx.currentTime;
    noise({ ft: 'lowpass', f: 380, f2: 170, a: 0.12, d: 0.6, vol: 0.16, pan });
    for (let i = 0; i < 6; i++) { const f = 95 + Math.random() * 120; tone({ t: t + i * 0.085 + Math.random() * 0.05, f, f2: f * 1.9, glide: 0.07, a: 0.012, d: 0.08, vol: 0.12, pan }); }
  };
  A.hiss = pan => {
    if (!A.ready || !gate('hiss', 0.2)) return;
    noise({ f: 1000, f2: 1500, q: 0.8, a: 0.09, d: 0.42, vol: 0.15, pan });
    tone({ f: 130, f2: 84, glide: 0.4, a: 0.03, d: 0.4, vol: 0.13, type: 'sawtooth', lp: 420, pan });
  };
  // Пасть захлопнулась
  A.snap = pan => {
    if (!A.ready || !gate('snap', 0.1)) return;
    tone({ f: 330, f2: 90, glide: 0.05, d: 0.08, vol: 0.4, type: 'triangle', pan });
    noise({ ft: 'lowpass', f: 2400, f2: 400, d: 0.06, vol: 0.32, pan });
    tone({ t: ctx.currentTime + 0.12, f: 150, f2: 62, glide: 0.2, a: 0.03, d: 0.22, vol: 0.24, pan }); // глотает
  };
  A.eelSpit = pan => {
    if (!A.ready || !gate('eelSpit', 0.1)) return;
    tone({ f: 120, f2: 420, glide: 0.09, a: 0.006, d: 0.12, vol: 0.28, pan });
    noise({ f: 700, f2: 1700, q: 0.8, a: 0.01, d: 0.16, vol: 0.22, pan });
  };
  // Лопнул карман с чернилами: тяжёлый мокрый выдох, и всё глохнет
  A.inkBurst = pan => {
    if (!A.ready || !gate('inkBurst', 0.2)) return;
    noise({ ft: 'lowpass', f: 1500, f2: 110, q: 0.7, a: 0.01, d: 1.3, vol: 0.4, pan });
    tone({ f: 120, f2: 34, glide: 0.8, a: 0.01, d: 1.4, vol: 0.34, pan });
    [0, 1, 3].forEach((s, i) => tone({ t: ctx.currentTime + 0.25 + i * 0.16, f: A.note(s) / 2, a: 0.25, d: 1.6, vol: 0.06, type: 'triangle', lp: 600, pan }));
  };
  // Вода вырвалась из камня и льётся
  A.gush = pan => {
    if (!A.ready || !gate('gush', 0.3)) return;
    tone({ f: 100, f2: 38, glide: 0.3, d: 0.5, vol: 0.34, pan });
    noise({ ft: 'lowpass', f: 900, f2: 1500, q: 0.6, a: 0.12, d: 5.8, vol: 0.2, pan });
    noise({ ft: 'lowpass', f: 320, f2: 200, q: 0.6, a: 0.3, d: 5.8, vol: 0.2, pan });
  };
  // Живой свет разлился под водой: низкие ноты всплывают одна за другой
  A.seaWake = pan => {
    if (!A.ready || !gate('seaWake', 0.5)) return;
    [0, 2, 4, 7].forEach((s, i) => tone({ t: ctx.currentTime + i * 0.17, f: A.note(s) / 2, a: 0.3, d: 2.2 - i * 0.2, vol: 0.085, type: 'triangle', lp: 900, pan }));
    noise({ ft: 'lowpass', f: 160, f2: 420, q: 0.6, a: 0.8, d: 1.6, vol: 0.16, pan });
  };
  // Вода вспухает: глухой гул всё выше
  A.seaSwell = pan => {
    if (!A.ready || !gate('seaSwell', 0.3)) return;
    tone({ f: 44, f2: 96, glide: 0.9, a: 0.5, d: 0.6, vol: 0.34, pan });
    noise({ ft: 'lowpass', f: 130, f2: 620, q: 0.8, a: 0.7, d: 0.4, vol: 0.24, pan });
  };
  // …и гейзер: удар снизу, рёв столба, плеск опавшей воды
  A.geyser = pan => {
    if (!A.ready || !gate('geyser', 0.3)) return;
    tone({ f: 74, f2: 190, glide: 0.16, a: 0.01, d: 0.3, vol: 0.4, pan });
    noise({ ft: 'lowpass', f: 420, f2: 1700, q: 0.6, a: 0.05, d: 1.3, vol: 0.34, pan });
    noise({ t: ctx.currentTime + 1.05, ft: 'lowpass', f: 1300, f2: 260, q: 0.6, a: 0.1, d: 0.9, vol: 0.2, pan });
  };
  // ---- Водомёт (pump.js) ----
  // Воды хватает на залп: два мягких тона вверх и пузырь; чем больше запас, тем выше
  A.pumpReady = (pan, n = 1) => {
    if (!A.ready || !gate('pumpReady', 0.4)) return;
    const t = ctx.currentTime, k = [1, 1.125, 1.333][n - 1] || 1;
    for (const [at, f, v] of [[0, 392, 0.12], [0.11, 587, 0.13]]) { tone({ t: t + at, f: f * k, a: 0.012, d: 0.55, vol: v, pan }); tone({ t: t + at, f: f * k * 2, a: 0.012, d: 0.25, vol: v * 0.22, pan }); }
    tone({ t: t + 0.05, f: 240, f2: 620, glide: 0.09, a: 0.01, d: 0.1, vol: 0.12, pan });
  };
  // Пьёт море: сосущий шум ползёт вверх, бульканье всё чаще, под ним — низкий гул
  A.pumpDrink = (pan, dur) => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    noise({ ft: 'bandpass', f: 190, f2: 760, q: 1.6, a: dur * 0.85, d: dur * 0.3, vol: 0.5, pan });
    noise({ ft: 'lowpass', f: 160, f2: 420, q: 0.8, a: dur * 0.9, d: dur * 0.25, vol: 0.3, pan });
    tone({ f: 46, f2: 104, glide: dur, a: dur * 0.8, d: dur * 0.35, vol: 0.32, pan });
    for (let i = 0; i < 9; i++) {
      const u = i / 9, f = 150 + 190 * u + Math.random() * 60;
      tone({ t: t + dur * (1 - (1 - u) ** 1.5), f, f2: f * 1.7, glide: 0.05, a: 0.006, d: 0.07, vol: 0.13 + 0.06 * u, pan });
    }
  };
  // Залп: удар
  A.pumpJet = pan => {
    if (!A.ready) return;
    tone({ f: 128, f2: 38, glide: 0.2, a: 0.006, d: 0.42, vol: 0.55, pan });
    noise({ ft: 'lowpass', f: 1500, f2: 420, q: 0.6, a: 0.012, d: 0.4, vol: 0.42, pan });
  };
  // За ним — рёв, пока столб бьёт: по короткому шуму каждые 0,2 с, внахлёст — ровный и живой. k — напор, 0…1: слабеет — рёв садится до
  // плеска; t — сколько уже бьёт: к долгому рёву ухо привыкает, и он отступает под музыку
  A.pumpRoar = (pan, k, t) => {
    if (!A.ready) return;
    const now = ctx.currentTime, v = k * (0.62 + 0.38 * Math.exp(-t * 1.6)), f = 0.45 + 0.55 * k;
    noise({ ft: 'lowpass', f: (720 + 260 * Math.random()) * f, f2: 540 * f, q: 0.5, a: 0.11, d: 0.42, vol: 0.27 * v, pan });
    if (t > 0.1) noise({ t: now + 0.05, ft: 'bandpass', f: (1300 + 300 * Math.random()) * f, q: 0.9, a: 0.1, d: 0.3, vol: 0.07 * v, pan });
  };
  // Столб бьёт в кирпич: мокрый шлепок
  A.pumpHit = pan => {
    if (!A.ready || !gate('pumpHit', 0.08)) return;
    noise({ ft: 'lowpass', f: 1500, f2: 300, q: 0.8, a: 0.004, d: 0.17, vol: 0.34, pan });
    tone({ f: 150 + 30 * Math.random(), f2: 70, glide: 0.08, d: 0.12, vol: 0.24, pan });
  };
  // Напор кончился: столб оседает и опадает дождём
  A.pumpEnd = pan => {
    if (!A.ready) return;
    const t = ctx.currentTime;
    noise({ t: t + 0.5, ft: 'lowpass', f: 1300, f2: 260, q: 0.6, a: 0.5, d: 1.2, vol: 0.2, pan });
    for (let i = 0; i < 14; i++) { const f = 300 + Math.random() * 380; tone({ t: t + 0.7 + Math.random() * 1.6, f, f2: f * 1.9, glide: 0.05, a: 0.005, d: 0.06, vol: 0.05, pan: (pan || 0) + Math.random() * 0.4 - 0.2 }); }
  };
  // Воды ещё мало: пустое «буль-буль»
  A.pumpDry = pan => {
    if (!A.ready || !gate('pumpDry', 0.4)) return;
    const t = ctx.currentTime;
    for (const [at, f] of [[0, 190], [0.1, 160], [0.2, 128]]) tone({ t: t + at, f, f2: f * 1.6, glide: 0.06, a: 0.008, d: 0.08, vol: 0.17, pan });
  };
  // Магнитная руда гудит: два близких низких тона, между ними биения
  A.hum = pan => {
    if (!A.ready || !gate('hum', 0.4)) return;
    for (const f of [82, 85.5, 164.6]) tone({ f, f2: f * 1.04, glide: 1, a: 0.35, d: 1.3, vol: f > 100 ? 0.05 : 0.13, type: 'triangle', lp: 500, pan });
  };
  // Лопнул корень: сухой треск и струна
  A.rootSnap = pan => {
    if (!A.ready || !gate('rootSnap', 0.1)) return;
    noise({ f: 900, f2: 300, q: 0.8, d: 0.09, vol: 0.5, pan });
    tone({ f: 210, f2: 74, glide: 0.12, d: 0.3, vol: 0.36, type: 'triangle', pan });
    for (let i = 0; i < 4; i++) noise({ t: ctx.currentTime + 0.05 + i * 0.05 + Math.random() * 0.03, f: 600 + Math.random() * 500, q: 3, d: 0.03, vol: 0.16, pan });
  };
  // Глыба повисла: корни приняли вес
  A.jolt = () => {
    if (!A.ready || !gate('jolt', 0.3)) return;
    tone({ f: 72, f2: 25, glide: 0.5, d: 1.1, vol: 0.55 });
    noise({ ft: 'lowpass', f: 700, f2: 90, q: 0.7, a: 0.006, d: 0.8, vol: 0.45 });
  };
  // Кристалл растёт: тихая нота снизу вверх, как пальцем по краю бокала
  A.iceGrow = (pan, n) => {
    if (!A.ready || !gate('iceGrow', 0.1)) return;
    const f = A.note(2 + (n || 0) % 8);
    tone({ f: f * 0.94, f2: f, glide: 0.5, a: 0.4, d: 1.1, vol: 0.09, pan }); tone({ f: f * 1.89, f2: f * 2.01, glide: 0.6, a: 0.5, d: 0.8, vol: 0.022, pan });
  };
  // …и бьётся, как тонкий бокал
  A.iceBreak = (pan, note) => {
    if (!A.ready || !gate('iceBreak', 0.03)) return;
    const n = 5 + (note || 0) % 7;
    goblet(A.note(n), 0.16, pan, 1.6); goblet(A.note(n + 4), 0.07, pan, 1.2, ctx.currentTime + 0.05);
    noise({ f: 1900, f2: 900, q: 0.9, d: 0.07, vol: 0.16, pan });
  };
  // Чёрное стекло: глухой хруст
  A.slagBreak = pan => {
    if (!A.ready || !gate('slagBreak', 0.03)) return;
    noise({ f: 850, f2: 400, q: 0.8, d: 0.14, vol: 0.4, pan });
    tone({ f: 240, f2: 110, glide: 0.07, d: 0.12, vol: 0.24, type: 'triangle', pan });
  };
  // Малёк: три быстрые нотки вверх
  A.foal = pan => {
    if (!A.ready || !gate('foal', 0.2)) return;
    [4, 6, 8].forEach((s, i) => goblet(A.note(s), 0.08, pan, 0.5, ctx.currentTime + i * 0.09));
  };
  // «Последний танец» (disco.js). Стекло — мягкое, без резкого верха: оно бьётся весь уровень
  // Зеркальце: how 0 — треснуло, 1 — вылетело, 2 — утянуло внутрь
  A.mirror = (pan, how) => {
    if (!A.ready || !gate('mirror' + how, how === 2 ? 0.09 : 0.03)) return;
    const t = ctx.currentTime, n = Math.floor(Math.random() * 5);
    if (how === 2) { tone({ f: A.note(3 + n), f2: 90, glide: 0.5, a: 0.05, d: 0.45, vol: 0.06, type: 'triangle', lp: 1400, pan }); return; }
    if (!how) { noise({ f: 1500, f2: 900, q: 0.9, d: 0.06, vol: 0.2, pan }); goblet(A.note(4 + n), 0.09, pan, 0.55); tone({ f: 210, f2: 120, glide: 0.05, d: 0.08, vol: 0.16, type: 'triangle', pan }); return; }
    noise({ f: 1900, f2: 700, q: 0.7, d: 0.16, vol: 0.27, pan });
    [0, 2, 5, 4].forEach((s, i) => goblet(A.note(3 + n + s), 0.1 - i * 0.015, pan + (Math.random() - 0.5) * 0.4, 0.8, t + 0.01 + i * (0.035 + Math.random() * 0.03)));
    tone({ f: 170, f2: 74, glide: 0.08, d: 0.13, vol: 0.26, pan });
  };
  // Шар бросает зеркала (disco-volley.js). Зайчик: how 0 — пополз по воде, 1 — замер
  A.sight = (pan, how) => {
    if (!A.ready || !gate('sight' + how, 0.1)) return;
    const t = ctx.currentTime;
    if (!how) { for (const [i, s] of [1, 2, 4].entries()) goblet(A.note(s), 0.05 + 0.012 * i, pan, 0.9, t + i * 0.13); tone({ f: 96, f2: 148, glide: 1.2, a: 0.5, d: 1.1, vol: 0.13, type: 'triangle', lp: 700, pan }); return; }
    goblet(A.note(5), 0.12, pan, 0.6); tone({ f: 196, f2: 150, glide: 0.06, d: 0.12, vol: 0.2, type: 'triangle', lp: 1000, pan });
  };
  // Зеркало (0) или зуб (1) сорвалось и летит, нарастая; 2 — ушло в воду
  A.fling = (pan, how) => {
    if (!A.ready || !gate('fling' + how, 0.08)) return;
    const t = ctx.currentTime;
    if (how === 2) { noise({ ft: 'lowpass', f: 1100, f2: 220, q: 0.7, d: 0.3, vol: 0.3, pan }); tone({ f: 180, f2: 62, glide: 0.2, d: 0.28, vol: 0.2, pan }); return; }
    if (how) clack(t, 170, 0.4, pan); else { noise({ f: 1500, f2: 700, q: 0.8, d: 0.09, vol: 0.24, pan }); goblet(A.note(3), 0.08, pan, 0.6); }
    noise({ t: t + 0.05, ft: 'lowpass', f: 260, f2: how ? 1100 : 1500, q: 1.1, a: 0.75, d: 0.25, vol: 0.26, pan });
    tone({ t: t + 0.05, f: how ? 80 : 110, f2: how ? 170 : 240, glide: 0.9, a: 0.6, d: 0.35, vol: 0.13, type: 'triangle', lp: 800, pan });
  };
  // Середина ракетки отбила осколок: упругий удар и чистый звон вверх
  A.parry = (pan, how) => {
    if (!A.ready || !gate('parry', 0.1)) return;
    const t = ctx.currentTime;
    tone({ f: 120, f2: 300, glide: 0.1, a: 0.004, d: 0.22, vol: 0.32, pan }); tone({ f: 210, f2: 130, glide: 0.05, d: 0.12, vol: 0.26, type: 'triangle', lp: 1100, pan });
    if (how) clack(t, 240, 0.4, pan);
    [2, 4, 6].forEach((s, i) => goblet(A.note(s + 1), 0.12 - 0.02 * i, pan, 1, t + 0.02 + i * 0.07));
  };
  // Край ракетки надкололо: хруст, и глухо осело вниз
  A.chip = pan => {
    if (!A.ready || !gate('chip', 0.2)) return;
    const t = ctx.currentTime;
    noise({ f: 760, f2: 240, q: 1.1, d: 0.16, vol: 0.5, pan }); tone({ f: 190, f2: 58, glide: 0.18, d: 0.4, vol: 0.4, type: 'triangle', lp: 900, pan });
    [0.05, 0.11, 0.2].forEach((at, i) => clack(t + at, 190 - 34 * i, 0.3 - 0.07 * i, pan));
  };
  // Корабль («Крушение»). Перебит подвес: лязг, и сталь стонет под весом вещи
  A.groan = pan => {
    if (!A.ready || !gate('groan', 0.25)) return;
    const t = ctx.currentTime, f = 86 + Math.random() * 18;
    clack(t, 150, 0.5, pan); noise({ f: 640, f2: 260, q: 1.4, d: 0.16, vol: 0.42, pan });
    for (const [r, v] of [[1, 0.20], [1.49, 0.13], [2.02, 0.07]]) tone({ t: t + 0.05, f: f * r * 1.25, f2: f * r * 0.8, glide: 0.9, a: 0.12, d: 0.95, vol: v, type: 'sawtooth', lp: 620, lp2: 190, pan });
    [0.32, 0.55, 0.71].forEach((at, i) => clack(t + at, 128 - 14 * i, 0.24 - 0.05 * i, pan));
  };
  // ---- Живой корабль (flesh.js): всё мокрое, низкое и противное ----
  // Хлюпанье сложено заранее из того, из чего оно и бывает: сотни пузырьков (у каждого своя нота, и она чуть ползёт вверх — так звучит пузырь
  // в жидкости), слизь, что чавкает сквозь «рот» из двух резонаторов, и глухой толчок мяса. Звуки готовятся по одному, пока корабль плывёт (brew).
  // spec: thud — [Гц в начале, в конце, с затухания, сила]; slop — чавканье: [с начала, с конца, резонансы в начале, в конце, дрожь в секунду, сила];
  // bub — пузыри: [сколько, с начала, с конца, Гц от, до, сила, в какую сторону с временем идёт высота]
  function wet(sec, { thud, slop = [], bub = [] }) {
    const TAU = 2 * Math.PI, rate = 22050, n = Math.ceil(sec * rate), b = ctx.createBuffer(1, n, rate), d = b.getChannelData(0), R = Math.random; let top = 1e-3;
    if (thud) { const [f0, f1, dec, amp] = thud; let p = 0; for (let i = 0; i < n && i < dec * 6 * rate; i++) { const t = i / rate; p += TAU * (f1 + (f0 - f1) * Math.exp(-t / (dec * 0.5))) / rate; d[i] += amp * Math.tanh(1.8 * Math.sin(p)) * Math.exp(-t / dec) * Math.min(1, t / 0.006); } }
    for (const [t0, t1, from, to, shake, amp] of slop) {
      const a = Math.floor(t0 * rate), e = Math.min(n, Math.floor(t1 * rate)), len = e - a, st = [0, 0, 0, 0]; let wob = 0, aim = 0, left = 0, air = 0;
      for (let i = 0; i < len; i++) {
        const u = i / len; if (--left <= 0) { left = rate / shake * (0.4 + 1.2 * R()); aim = R() < 0.3 ? (shake > 30 ? 0.08 : 0.34) : 0.4 + 0.6 * R(); }
        wob += (aim - wob) * 0.004; air += (R() * 2 - 1 - air) * 0.35; const x = air * wob * Math.sin(Math.PI * Math.min(1, u * 1.05)) ** 0.7; let y = 0;
        for (let k = 0; k < 2; k++) { const w = 2 * Math.sin(Math.PI * (from[k] * (to[k] / from[k]) ** u) * (1 + 0.10 * (wob - 0.5)) / rate); st[k * 2] += w * st[k * 2 + 1]; st[k * 2 + 1] += w * (x - st[k * 2] - 0.16 * st[k * 2 + 1]); y += st[k * 2 + 1] * (k ? 0.55 : 1); }
        d[a + i] += amp * y;
      }
    }
    for (const [count, t0, t1, lo, hi, amp, turn = 0] of bub) for (let j = 0; j < count; j++) {
      const u = R(), at = Math.floor((t0 + (t1 - t0) * u) * rate), f = lo * (hi / lo) ** clamp(R() * (1 - Math.abs(turn)) + (turn > 0 ? u : 1 - u) * Math.abs(turn), 0, 1), dec = (4 + 5 * R()) / f, v = amp * (0.25 + 0.75 * R() * R()), up = 0.5 + 1.6 * R(), len = Math.min(n - at, Math.ceil(dec * 5 * rate)); let p = 0;
      for (let i = 0; i < len; i++) { const t = i / rate; p += TAU * f * (1 + up * t / (dec * 5)) / rate; d[at + i] += v * Math.sin(p) * Math.exp(-t / dec) * Math.min(1, t * f * 0.7); }
    }
    for (let i = 0; i < n; i++) top = Math.max(top, Math.abs(d[i]));
    for (let i = 0; i < n; i++) d[i] *= 0.9 / top * Math.min(1, (n - i) / (0.02 * rate));
    return b;
  }
  const RECIPE = {
    squish: [4, () => wet(0.36, { thud: [150, 62, 0.045, 0.55], slop: [[0, 0.26, [620, 1450], [250, 760], 48, 1.5]], bub: [[16, 0.01, 0.26, 150, 620, 0.42, -0.7]] })],          // вошёл: выдавливает
    slurp: [4, () => wet(0.34, { slop: [[0, 0.22, [230, 720], [680, 1650], 36, 1.7]], bub: [[11, 0, 0.20, 190, 700, 0.34, 0.7], [1, 0.205, 0.21, 230, 250, 2.2], [3, 0.22, 0.28, 300, 560, 0.5]] })], // вышел: всосало и чпок
    plop: [4, () => wet(0.24, { thud: [118, 262, 0.05, 1.1], slop: [[0, 0.07, [260, 640], [620, 1300], 64, 1.5]], bub: [[1, 0.035, 0.04, 250, 290, 2.1], [4, 0.05, 0.15, 300, 560, 0.4, 0.5]] })],                          // мясо распрямилось и выстрелило мячом: чпок
    puffUp: [3, () => wet(0.34, { slop: [[0, 0.26, [170, 400], [330, 760], 15, 1.2]], bub: [[9, 0, 0.24, 84, 240, 0.55, 0.8]] })],                                                                                       // рот раздувается
    spew: [3, () => wet(0.46, { thud: [176, 58, 0.05, 1.1], slop: [[0, 0.12, [1000, 1700], [420, 900], 82, 2.3], [0.08, 0.36, [480, 980], [250, 580], 32, 1.2]], bub: [[13, 0, 0.26, 180, 720, 0.5, -0.3]] })],             // плюнул
    splat: [4, () => wet(0.62, { thud: [170, 48, 0.055, 0.9], slop: [[0, 0.17, [900, 1700], [260, 620], 70, 2.1]], bub: [[12, 0, 0.12, 180, 700, 0.5], [13, 0.10, 0.52, 260, 980, 0.34, -0.3]] })],
    sacPop: [2, () => wet(1.5, { thud: [190, 42, 0.10, 1.2], slop: [[0, 0.22, [1000, 1800], [240, 560], 60, 2.2], [0.10, 1.25, [330, 820], [190, 460], 17, 1.5]], bub: [[22, 0, 0.3, 130, 620, 0.6], [46, 0.12, 1.35, 78, 330, 0.62, -0.55], [14, 0.4, 1.4, 300, 800, 0.18]] })],
    bowel: [3, () => wet(1.5, { slop: [[0, 1.3, [170, 420], [240, 560], 9, 0.9]], bub: [[24, 0.05, 1.3, 68, 250, 0.7, 0.35], [6, 0.3, 1.3, 260, 480, 0.22]] })],                          // заурчало в кишках
    breath: [2, () => wet(4.2, { slop: [[0, 1.5, [250, 640], [430, 980], 21, 0.8], [1.7, 4.1, [420, 900], [170, 480], 25, 1.15]], bub: [[16, 1.8, 3.9, 70, 190, 0.20, -0.4], [5, 0.3, 1.4, 180, 340, 0.10]] })],
    chew: [3, () => wet(0.20, { slop: [[0, 0.15, [300, 880], [520, 1150], 60, 1.6]], bub: [[9, 0, 0.14, 170, 480, 0.4]], thud: [120, 70, 0.03, 0.5] })],                                          // жуёт
    rip: [2, () => wet(0.95, { thud: [150, 44, 0.08, 1], slop: [[0, 0.30, [1000, 1800], [420, 900], 85, 2.1], [0.10, 0.80, [480, 900], [190, 460], 30, 1.3]], bub: [[20, 0.05, 0.85, 110, 560, 0.5, -0.4]] })],                // пуповина рвётся
    moan: [2, () => wet(1.9, { thud: [84, 50, 0.30, 0.7], slop: [[0, 1.8, [230, 560], [118, 350], 13, 1.4]], bub: [[14, 0.3, 1.7, 66, 170, 0.35, -0.5]] })],                                                         // орган стонет
    // путешествие внутрь тела (body.js)
    cramp: [2, () => wet(2.4, { thud: [62, 40, 0.5, 0.5], slop: [[0, 1.5, [150, 360], [300, 760], 12, 1.3], [1.35, 2.3, [700, 1300], [200, 520], 26, 2.0]], bub: [[26, 0.1, 1.5, 58, 210, 0.55, 0.7], [18, 1.4, 2.2, 120, 420, 0.4, -0.6]] })],  // желудок сводит: нарастает и отпускает
    squelch: [2, () => wet(0.9, { thud: [130, 46, 0.11, 1], slop: [[0, 0.5, [480, 1150], [190, 520], 40, 2.2]], bub: [[26, 0, 0.7, 90, 420, 0.6, -0.5]] })],                                                    // стенка надавила
    hatch: [3, () => wet(0.7, { thud: [210, 90, 0.03, 0.5], slop: [[0, 0.16, [1100, 1900], [500, 1000], 90, 1.8], [0.14, 0.62, [520, 1000], [300, 760], 34, 1.1]], bub: [[14, 0.05, 0.6, 260, 760, 0.5, 0.3]] })],                      // яйцо лопнуло, вылезает
    squash: [3, () => wet(0.34, { thud: [190, 70, 0.04, 0.8], slop: [[0, 0.20, [1000, 1900], [360, 820], 80, 2.2]], bub: [[12, 0, 0.22, 240, 820, 0.5, -0.6]] })],                                                        // раздавили личинку
    knit: [3, () => wet(0.42, { slop: [[0, 0.36, [620, 1300], [820, 1500], 60, 0.7]], bub: [[11, 0, 0.34, 420, 900, 0.5, 0.8]] })],                                                                                        // штопает рану
    wheeze: [3, () => wet(0.9, { slop: [[0, 0.8, [680, 1500], [320, 820], 24, 1.7]], bub: [[9, 0.05, 0.6, 180, 420, 0.25, -0.5]] })],                                                                                      // лёгкое проткнули
    plip: [4, () => wet(0.16, { bub: [[1, 0, 0.001, 420, 760, 1], [2, 0.03, 0.09, 500, 980, 0.35]] })],
  };
  const pots = {};
  // Приготовить ещё один звук; true — всё готово
  A.brew = () => { if (!A.ready) return true; for (const k in RECIPE) { const q = pots[k] || (pots[k] = []); if (q.length < RECIPE[k][0]) { q.push(RECIPE[k][1]()); return false; } } return true; };
  function ladle(name, pan, vol, { rate = 1, top = 2600, t = 0 } = {}) {
    const q = pots[name] || (pots[name] = []); if (!q.length) q.push(RECIPE[name][1]());
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = out(pan); let i = Math.floor(Math.random() * q.length); if (i === q.last && q.length > 1) i = (i + 1) % q.length; q.last = i;
    src.buffer = q[i]; src.playbackRate.value = rate * (0.90 + 0.20 * Math.random()); f.type = 'lowpass'; f.Q.value = 0.4; f.frequency.value = top; g.gain.value = vol;
    src.connect(f); f.connect(g); src.start(ctx.currentTime + t); free(src, [src, f, g, g.p]);
  }
  A.squish = (pan, v = 1) => { if (A.ready && gate('squish', 0.06)) ladle('squish', pan, 0.32 * v); };                 // мяч входит в плоть
  A.plop = pan => { if (A.ready && gate('plop', 0.05)) ladle('plop', pan, 0.44); };                                   // …и вылетает: чпок
  A.puffUp = pan => { if (A.ready && gate('puffUp', 0.1)) ladle('puffUp', pan, 0.34, { top: 1400 }); };                  // рот раздулся, сейчас плюнет
  A.spew = pan => { if (A.ready && gate('spew', 0.1)) { ladle('spew', pan, 0.58); press(ctx.currentTime, 0.2); } };   // плюнул
  A.slurp = pan => { if (A.ready && gate('slurp', 0.06)) ladle('slurp', pan, 0.32); };                                // …и выплёвывается
  A.splat = (pan, v = 1) => { if (A.ready && gate('splat', 0.05)) ladle('splat', pan, 0.46 * v, { rate: 1.15 - 0.2 * v }); }; // рана, клетка лопнула
  A.rip = pan => { if (!A.ready || !gate('rip', 0.15)) return; ladle('rip', pan, 0.62); press(ctx.currentTime, 0.25); };
  A.wrench = pan => { if (!A.ready || !gate('wrench', 0.25)) return; ladle('rip', pan, 0.58, { rate: 0.60, top: 1500 }); ladle('squelch', pan, 0.46, { rate: 0.72, t: 0.10, top: 1600 }); ladle('rip', pan, 0.30, { rate: 0.95, t: 0.22 }); press(ctx.currentTime, 0.3); }; // орган вырвало из стены с мясом
  A.moan = pan => { if (A.ready && gate('moan', 0.5)) ladle('moan', pan, 0.34, { top: 1100 }); };
  A.gash = (pan, v = 1) => { if (A.ready && gate('gash', 0.05)) ladle('splat', pan, 0.40 * v, { rate: 0.82 }); };                 // рана на сосуде
  A.cramp = pan => { if (A.ready && gate('cramp', 1)) ladle('cramp', pan, 0.50, { top: 1500 }); };
  A.squelch = pan => { if (A.ready && gate('squelch', 0.3)) ladle('squelch', pan, 0.52); };
  A.hatch = pan => { if (A.ready && gate('hatch', 0.2)) ladle('hatch', pan, 0.42); };
  A.squash = pan => { if (A.ready && gate('squash', 0.05)) ladle('squash', pan, 0.46); };
  A.knit = pan => { if (A.ready && gate('knit', 0.2)) ladle('knit', pan, 0.16, { top: 1800 }); };
  A.wheeze = pan => { if (A.ready && gate('wheeze', 0.06)) { ladle('wheeze', pan, 0.30); ladle('splat', pan, 0.16, { rate: 1.1 }); } };
  A.gullet = pan => { if (!A.ready || !gate('gullet', 1)) return; for (let i = 0; i < 5; i++) ladle('slurp', pan, 0.16 + 0.03 * i, { rate: 0.95 - 0.11 * i, t: i * 0.11, top: 1400 }); };                    // корабль сглотнул: дальше — другая часть тела
  A.bellows = (pan, inhale) => { if (A.ready && gate('bellows', 1)) noise({ f: inhale ? 380 : 760, f2: inhale ? 900 : 260, q: 1.1, a: 0.7, d: 1.3, vol: 0.10, pan }); };                                           // вдох и выдох, когда музыка выключена
  A.peep = (pan, v = 1) => { if (!A.ready || !gate('peep', 0.15)) return; const t = ctx.currentTime; for (let i = 0; i < 3; i++) tone({ t: t + i * 0.07 + 0.02 * Math.random(), f: 720 + 160 * Math.random(), f2: 980, glide: 0.04, d: 0.05, vol: 0.05 * v, type: 'triangle', lp: 1500, pan }); }; // зародыш пищит
  A.chew = pan => { if (A.ready && gate('chew', 0.08)) ladle('chew', pan, 0.30); };
  // Кость: сухой стук, чем ближе к концу, тем ниже; сломалась — хруст
  A.bone = (pan, left = 2) => { if (!A.ready || !gate('bone', 0.05)) return; const t = ctx.currentTime, f = 250 + 45 * left; clack(t, f, 0.50, pan); tone({ f: f * 1.72, f2: f * 1.6, glide: 0.05, d: 0.07, vol: 0.13, type: 'triangle', lp: 1500, pan }); noise({ t: t + 0.02, f: 900, f2: 520, q: 2, d: 0.05, vol: 0.10, pan }); };
  A.boneBreak = pan => { if (!A.ready || !gate('boneBreak', 0.06)) return; const t = ctx.currentTime; for (let i = 0; i < 7; i++) clack(t + i * 0.022 + 0.02 * Math.random(), 190 + 210 * Math.random(), 0.30 * (1 - i * 0.09), pan); tone({ f: 130, f2: 62, glide: 0.1, d: 0.16, vol: 0.26, pan }); noise({ ft: 'lowpass', f: 1500, f2: 300, q: 0.8, d: 0.16, vol: 0.20, pan }); };
  // Нерв: глухой разряд, дрожит и гаснет
  A.nerve = pan => { if (!A.ready || !gate('nerve', 0.1)) return; const t = ctx.currentTime; for (let i = 0; i < 9; i++) { const at = t + i * 0.026 + 0.012 * Math.random(), v = 0.17 * (1 - i / 10); noise({ t: at, f: 620 + 500 * Math.random(), q: 3, d: 0.022, vol: v, pan: (pan || 0) + 0.3 * (Math.random() - 0.5) }); } tone({ f: 92, f2: 54, glide: 0.25, a: 0.004, d: 0.30, vol: 0.20, type: 'sawtooth', lp: 520, pan }); tone({ f: 300, f2: 190, glide: 0.2, d: 0.2, vol: 0.07, type: 'square', lp: 900, pan }); };
  A.sacPop = pan => { if (!A.ready || !gate('sacPop', 0.08)) return; ladle('sacPop', pan, 0.74); press(ctx.currentTime, 0.3); };   // мешок: хлопок, и жижа вываливается, булькая
  A.bowel = pan => { if (A.ready && gate('bowel', 0.8)) ladle('bowel', pan, 0.13, { top: 1100 }); };
  A.breath = pan => { if (A.ready && gate('breath', 3)) ladle('breath', pan, 0.18, { top: 1300 }); };                 // корабль вздохнул
  A.plip = (pan, v = 1) => { if (A.ready && gate('plip', 0.05)) ladle('plip', pan, 0.08 * v, { rate: 0.8 + 0.5 * Math.random() }); }; // капля
  A.fizz = pan => { if (!A.ready || !gate('fizz', 0.12)) return; noise({ f: 1100, f2: 620, q: 0.9, a: 0.03, d: 0.34, vol: 0.028, pan }); ladle('plip', pan, 0.055, { rate: 0.7 }); };
  // Огромное сердце: тук-тук сквозь мясо
  A.throb = (pan, v = 1) => { if (!A.ready || !gate('throb', 0.4)) return; if (!beats) beats = [flesh(0.28, 104, 300, 0.052), flesh(0.2, 132, 380, 0.038)]; beats.forEach((b, i) => { const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = out(pan); src.buffer = b; src.playbackRate.value = 0.80; f.type = 'lowpass'; f.frequency.value = 620; g.gain.value = 0.26 * v * (i ? 0.66 : 1); src.connect(f); f.connect(g); src.start(ctx.currentTime + i * 0.24); free(src, [src, f, g, g.p]); }); };
  A.tooth = pan => { if (!A.ready || !gate('tooth', 0.05)) return; const t = ctx.currentTime; clack(t, 330, 0.34, pan); tone({ f: 640, f2: 520, glide: 0.06, d: 0.09, vol: 0.1, type: 'triangle', lp: 1400, pan }); clack(t + 0.05, 210, 0.16, pan); };
  // Вещь на цепях задела соседку: глухой звяк. v — насколько сильно
  A.clank = (pan, v = 0.5) => {
    if (!A.ready || !gate('clank', 0.12)) return;
    const t = ctx.currentTime, f = 150 + Math.random() * 50;
    clack(t, f, 0.16 + 0.34 * v, pan); tone({ f: f * 2.6, f2: f * 2.4, glide: 0.3, a: 0.003, d: 0.34, vol: 0.05 + 0.08 * v, type: 'triangle', lp: 1100, pan }); clack(t + 0.05 + 0.03 * Math.random(), f * 0.8, 0.1 + 0.14 * v, pan);
  };
  // Вещь рухнула в море: удар, толща воды ахнула, и всё осыпается вниз. big — насколько он велик
  A.founder = (pan, big = 1) => {
    if (!A.ready || !gate('founder', 0.15)) return;
    const t = ctx.currentTime;
    tone({ f: 96, f2: 28, glide: 0.42, a: 0.004, d: 0.95, vol: 0.5 * big, pan }); noise({ ft: 'lowpass', f: 1500, f2: 150, q: 0.7, a: 0.004, d: 0.55, vol: 0.44 * big, pan });
    noise({ t: t + 0.10, ft: 'lowpass', f: 420, f2: 1300, q: 0.6, a: 0.22, d: 0.95, vol: 0.30 * big, pan }); // стена брызг
    for (let i = 0; i < 6; i++) clack(t + 0.06 + i * 0.07 + Math.random() * 0.04, 170 - 16 * i, 0.26 - 0.03 * i, pan + (Math.random() - 0.5) * 0.5);
    tone({ t: t + 0.35, f: 62, f2: 34, glide: 1.0, a: 0.2, d: 1.1, vol: 0.22 * big, type: 'triangle', lp: 300, pan });
  };
  // Рубильник: щелчок, гул — и прожекторы горят
  A.lightsOn = pan => {
    if (!A.ready || !gate('lightsOn', 0.3)) return;
    const t = ctx.currentTime;
    noise({ ft: 'lowpass', f: 1600, f2: 300, d: 0.05, vol: 0.4, pan }); tone({ f: 120, f2: 52, glide: 0.09, d: 0.22, vol: 0.4, pan });
    for (const [i, f] of [98, 98.7, 147].entries()) tone({ t: t + 0.04, f: f * 0.8, f2: f, glide: 0.3, a: 0.12, d: 1.1, vol: i < 2 ? 0.08 : 0.05, type: 'triangle', lp: 700, pan });
  };
  // …и выбило пробки: хлопок, и всё сползает вниз
  A.powerCut = pan => {
    if (!A.ready || !gate('powerCut', 0.3)) return;
    noise({ ft: 'lowpass', f: 2200, f2: 200, d: 0.12, vol: 0.42, pan });
    tone({ f: 220, f2: 34, glide: 1.3, a: 0.01, d: 1.5, vol: 0.26, type: 'triangle', lp: 900, lp2: 160, pan });
    tone({ f: 110, f2: 28, glide: 1.1, d: 1.3, vol: 0.24, pan });
  };
  // Первая дыра: музыка спотыкается, из шара тянет холодом
  A.stumble = pan => {
    if (!A.ready || !gate('stumble', 0.5)) return;
    AK.Orchestra.lull(1.3);
    tone({ f: 330, f2: 110, glide: 0.5, a: 0.01, d: 0.6, vol: 0.12, type: 'triangle', lp: 900, pan });
    tone({ t: ctx.currentTime + 0.35, f: 46, f2: 62, glide: 1.4, a: 0.7, d: 1.3, vol: 0.34 });
    noise({ t: ctx.currentTime + 0.3, ft: 'lowpass', f: 140, f2: 420, q: 0.8, a: 0.9, d: 1, vol: 0.16 });
  };
  // Мяч провалился внутрь — и вылетел, как из пращи
  A.swallow = pan => {
    if (!A.ready || !gate('swallow', 0.1)) return;
    tone({ f: 260, f2: 58, glide: 0.34, a: 0.01, d: 0.45, vol: 0.3, pan });
    noise({ ft: 'lowpass', f: 900, f2: 130, q: 0.7, a: 0.02, d: 0.5, vol: 0.2, pan });
  };
  A.sling = pan => {
    if (!A.ready || !gate('sling', 0.1)) return;
    tone({ f: 90, f2: 420, glide: 0.16, a: 0.01, d: 0.24, vol: 0.28, pan });
    noise({ ft: 'lowpass', f: 500, f2: 1900, q: 0.7, a: 0.03, d: 0.26, vol: 0.22, pan });
  };
  // Музыкальная шкатулка. Зубец стального гребня: щипок и чистая нота, без резкого верха
  const tine = (f, vol, pan, d, t) => { tone({ t, f, a: 0.002, d, vol, pan }); if (f < 1100) tone({ t, f: f * 2.76, a: 0.002, d: d * 0.16, vol: vol * 0.22, pan }); tone({ t, f: f * 0.5, f2: f * 0.42, a: 0.001, d: 0.05, vol: vol * 0.6, type: 'triangle', lp: 900, pan }); };
  const clack = (t, f, vol, pan) => { noise({ t, ft: 'lowpass', f: f * 5, f2: f * 1.6, q: 0.9, d: 0.035, vol, pan }); tone({ t, f, f2: f * 0.6, glide: 0.03, d: 0.05, vol: vol * 0.7, type: 'triangle', lp: 1200, pan }); };
  // Мяч катится по шестерням: каждый зуб — щелчок и нота, всё выше
  A.cog = (pan, n) => {
    if (!A.ready || !gate('cog', 0.02)) return;
    const t = ctx.currentTime;
    clack(t, 230, 0.17, pan); tine(A.note(2 + (n || 0)), 0.17, pan, 1.1, t + 0.004); tine(A.note(4 + (n || 0)), 0.06, -pan, 0.9, t + 0.05);
  };
  // Шкатулка заводится: ключ взялся за пружину, потом собачка щёлкает — всё выше и туже
  A.windup = pan => {
    if (!A.ready || !gate('windup', 1)) return;
    const t = ctx.currentTime;
    clack(t, 130, 0.34, pan); clack(t + 0.09, 170, 0.26, pan);
    for (const [i, f] of [41, 41.7].entries()) tone({ f, f2: f * 1.12, glide: 1.4, a: 0.3, d: 1.5, vol: 0.18 - i * 0.03, pan });
  };
  A.ratchet = (pan, n = 0) => {
    if (!A.ready || !gate('ratchet', 0.05)) return;
    const t = ctx.currentTime, u = Math.min(1, n / 26);
    clack(t, 175 + 130 * u + (n % 2) * 22, 0.5, pan); clack(t + 0.045, 150 + 90 * u, 0.26, pan);
    for (const k of [1, 1.013]) tone({ t: t + 0.02, f: (58 + 62 * u) * k, f2: (62 + 68 * u) * k, glide: 0.16, a: 0.05, d: 0.2, vol: 0.10 + 0.05 * u, type: 'triangle', lp: 520, pan }); // пружина кряхтит
  };
  // Завелась: отпустили — жужжит, и гребень пробегает снизу вверх
  A.wound = pan => {
    if (!A.ready || !gate('wound', 1)) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 16; i++) clack(t + 0.9 * (1 - (1 - i / 16) ** 1.6), 260 - 6 * i, 0.10, pan);
    tone({ f: 124, f2: 66, glide: 0.8, a: 0.02, d: 0.9, vol: 0.16, type: 'triangle', lp: 700, pan });
    for (let i = 0; i < 10; i++) tine(A.note(i), 0.09, (i / 9 - 0.5) * 0.9, 1, t + 0.12 + i * 0.05);
  };
  // Пояс зеркал сорван: звенит от края до края
  const belt = (pan, t) => { for (let i = 0; i < 9; i++) goblet(A.note(2 + i), 0.075, pan + (i / 8 - 0.5) * 1.2, 1, t + i * 0.075); };
  A.choke = pan => {
    if (!A.ready || !gate('choke', 0.5)) return;
    const t = ctx.currentTime;
    for (const [at, v] of [[0, 1], [0.17, 0.75]]) { tone({ t: t + at, f: 120, f2: 34, glide: 0.2, d: 0.45, vol: 0.5 * v, pan }); noise({ t: t + at, ft: 'lowpass', f: 1300, f2: 160, d: 0.25, vol: 0.4 * v, pan }); }
    belt(pan, t + 0.28);
  };
  // Мяч попал между зубьев: хруст, колёса проскакивают — и встали; шар дёрнуло, пояс зеркал слетел
  A.jam = pan => {
    if (!A.ready || !gate('jam', 0.5)) return;
    const t = ctx.currentTime;
    noise({ f: 620, f2: 240, q: 1.6, d: 0.3, vol: 0.5, pan }); tone({ f: 120, f2: 32, glide: 0.24, d: 0.6, vol: 0.55, pan });
    for (const f of [147, 155.5, 208]) tone({ f, f2: f * 0.62, glide: 0.28, a: 0.004, d: 0.5, vol: 0.10, type: 'sawtooth', lp: 900, lp2: 240, pan }); // металл стонет
    [0.10, 0.17, 0.27, 0.42].forEach((at, i) => clack(t + at, 210 - 30 * i, 0.30 - 0.04 * i, pan));
    belt(pan, t + 0.36);
  };
  // Мяч бьёт по шестерне: k — 0 большая, 1 средняя, 2 малая. Чем больше, тем ниже гудит, и зубья звякают
  A.gearHit = (pan, k = 0) => {
    if (!A.ready || !gate('gearHit', 0.05)) return;
    const t = ctx.currentTime, f = [104, 156, 233][k];
    noise({ f: 560, f2: 260, q: 1.3, d: 0.12, vol: 0.34, pan }); clack(t, f * 1.7, 0.42, pan);
    for (const [r, v, d] of [[1, 0.24, 0.9], [2.32, 0.09, 0.55], [1.02, 0.14, 0.7]]) tone({ t, f: f * r, f2: f * r * 0.985, glide: 0.4, a: 0.002, d, vol: v, type: r > 2 ? 'sine' : 'triangle', lp: 1100, pan });
    for (let i = 0; i < 3; i++) clack(t + 0.05 + i * 0.05, 250 - 20 * i, 0.14 - 0.03 * i, pan);
  };
  // Шестерня вылетела: хруст зубьев, стон металла, и гудит, удаляясь
  A.gearOut = (pan, k = 0) => {
    if (!A.ready || !gate('gearOut', 0.08)) return;
    const t = ctx.currentTime, f = [82, 123, 185][k], v = [1, 0.8, 0.62][k];
    noise({ f: 780, f2: 260, q: 1.1, d: 0.26, vol: 0.5 * v, pan }); tone({ f: 150, f2: 40, glide: 0.18, d: 0.45, vol: 0.5 * v, pan });
    for (let i = 0; i < 6; i++) clack(t + 0.02 + i * 0.042 + Math.random() * 0.02, 280 - 18 * i, (0.26 - 0.03 * i) * v, pan + (Math.random() - 0.5) * 0.4);
    for (const r of [1, 1.503, 2.26]) for (let i = 0; i < 4; i++) tone({ t: t + 0.05 + i * 0.13, f: f * r * (1 - 0.05 * i), a: 0.004, d: 0.34, vol: 0.11 * v / r * (1 - 0.18 * i), type: 'triangle', lp: 1200, pan }); // кувыркается: гудит волнами
  };
  // …и ушла в воду
  A.gearSink = (pan, k = 0) => {
    if (!A.ready || !gate('gearSink', 0.1)) return;
    const t = ctx.currentTime, v = [1, 0.7, 0.45][k];
    noise({ ft: 'lowpass', f: 1500, f2: 160, q: 0.7, a: 0.008, d: 0.7, vol: 0.42 * v, pan }); tone({ f: 92, f2: 34, glide: 0.3, d: 0.6, vol: 0.4 * v, pan });
    for (let i = 0; i < 7; i++) { const f = 110 + Math.random() * 130; tone({ t: t + 0.25 + i * 0.09 + Math.random() * 0.05, f, f2: f * 1.8, glide: 0.07, a: 0.012, d: 0.08, vol: 0.11 * v, pan }); }
  };
  // Сердце притянуло шестерню на дыру: лязгнула и встала в зацепление
  A.clasp = (pan, k = 0) => {
    if (!A.ready || !gate('clasp', 0.1)) return;
    const t = ctx.currentTime, f = [98, 147, 220][k];
    tone({ f: 120, f2: 52, glide: 0.08, d: 0.3, vol: 0.5, pan }); noise({ ft: 'lowpass', f: 1200, f2: 240, d: 0.14, vol: 0.34, pan });
    for (let i = 0; i < 4; i++) clack(t + 0.07 + i * 0.07, 190 + 24 * i, 0.26 - 0.04 * i, pan);
    for (const r of [1, 2.01]) tone({ t: t + 0.01, f: f * r, a: 0.003, d: 0.8, vol: 0.14 / r, type: 'triangle', lp: 900, pan });
  };
  // Удар сердца посчитан заранее: два толчка, второй короче и выше. Самый низ телефон не воспроизводит, поэтому в толчке есть и глухой
  // шлепок около mid, 200–600 Гц: он и слышен из любого динамика. Это шум, а не нота: сердце — плоть, а не барабан. Выше — почти ничего
  let beats = null;
  function flesh(sec, f, mid, fall) {
    const rate = ctx.sampleRate, n = Math.ceil(sec * rate), b = ctx.createBuffer(1, n, rate), d = b.getChannelData(0), slap = new Float32Array(n), w = 2 * Math.sin(Math.PI * mid / rate), soft = 1 - Math.exp(-2 * Math.PI * 650 / rate), rnd = AK.U.rng(29);
    let p = 0, lo = 0, band = 0, l1 = 0, l2 = 0, top = 0, hard = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate, end = Math.min(1, (n - i) / (0.03 * rate)), rise = Math.min(1, t / 0.008) ** 2 * end;
      p += 2 * Math.PI * f * (0.52 + 0.48 * Math.exp(-t / 0.03)) / rate;
      d[i] = Math.tanh(2 * Math.sin(p) * Math.exp(-t / fall)) * rise;
      lo += w * band; band += w * (rnd() * 2 - 1 - lo - 0.8 * band);
      l1 += (band - l1) * soft; l2 += (l1 - l2) * soft;
      slap[i] = l2 * rise * Math.exp(-t / (fall * 0.75)); top = Math.max(top, Math.abs(d[i])); hard = Math.max(hard, Math.abs(slap[i]));
    }
    for (let i = 0; i < n; i++) d[i] = 0.4 * d[i] / top + slap[i] / hard;
    return b;
  }
  // Сердце шара бьётся. k — насколько ему плохо: ближе и громче; open — насколько его видно, 0…1: за скорлупой оно глухое;
  // left — через сколько секунд толчок будет виден, gap — через сколько за ним второй. Музыка под толчком чуть приседает
  A.heartbeat = (pan, k = 0, open = 1, left = 0, gap = 0.24) => {
    if (!A.ready) return;
    if (!beats) beats = [flesh(0.28, 104, 300, 0.052), flesh(0.2, 132, 380, 0.038)];
    const at = Math.max(ctx.currentTime, A.now() + left), v = 0.95 * (0.3 + 0.7 * k) * (0.5 + 0.5 * open);
    beats.forEach((b, i) => {
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = out(pan), t = at + i * gap;
      src.buffer = b; src.playbackRate.value = 0.97 + 0.06 * Math.random();
      f.type = 'lowpass'; f.Q.value = 0.5; f.frequency.value = 260 * 5 ** open;
      g.gain.value = v * (i ? 0.66 : 1);
      src.connect(f); f.connect(g); src.start(t); free(src, [src, f, g, g.p]);
      press(t, 0.34 * v * (i ? 0.6 : 1));
    });
  };
  // Лопнул виток пружины: удар стали, гудит, ноты гребня осыпаются — с каждым витком ниже
  A.coil = (pan, n) => {
    if (!A.ready || !gate('coil', 0.3)) return;
    const t = ctx.currentTime, k = 0.84 ** ((n || 1) - 1);
    noise({ ft: 'lowpass', f: 1700, f2: 140, q: 0.7, d: 0.5, vol: 0.42, pan }); tone({ f: 130 * k, f2: 28, glide: 0.5, d: 1.2, vol: 0.55, pan });
    for (const [i, f] of [196, 293.7, 199].entries()) for (const c of [0, 1]) tone({ t: t + c * 0.17, f: f * k * (c ? 0.94 : 1.35), f2: f * k * (c ? 1.02 : 0.9), glide: 0.16, a: 0.003, d: c ? 1.3 - 0.2 * i : 0.2, vol: 0.13 - 0.03 * i, type: 'triangle', lp: 1300, lp2: 320, pan });
    for (let i = 0; i < 7; i++) tine(A.note(11 - i) * k, 0.10 - i * 0.008, (i - 3) * 0.16, 0.9, t + 0.12 + i * i * 0.013 + i * 0.075);
  };
  // Скорлупа осыпается в воду: стекло всё ниже, под ним плещет и гудит
  A.collapse = pan => {
    if (!A.ready || !gate('collapse', 1)) return;
    const t = ctx.currentTime;
    tone({ f: 96, f2: 30, glide: 0.5, d: 1.1, vol: 0.5, pan }); noise({ ft: 'lowpass', f: 1800, f2: 180, q: 0.7, a: 0.03, d: 2.0, vol: 0.28, pan });
    for (let i = 0; i < 18; i++) goblet(A.note(13 - i * 0.65 | 0), 0.07, (Math.random() - 0.5) * 1.2, 0.8, t + 0.05 + i * 0.1 + Math.random() * 0.05);
    for (let i = 0; i < 9; i++) noise({ t: t + 0.9 + i * 0.17 + Math.random() * 0.08, ft: 'lowpass', f: 900 + Math.random() * 500, f2: 240, q: 0.8, a: 0.01, d: 0.22, vol: 0.12, pan: (Math.random() - 0.5) * 0.9 });
  };
  // Цепь не держит: металл стонет, всё выше и чаще
  A.chainCreak = pan => {
    if (!A.ready || !gate('chainCreak', 0.8)) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 9; i++) {
      const at = t + 1.0 * (1 - (1 - i / 9) ** 1.5), f = 92 * 1.075 ** i;
      tone({ t: at, f, f2: f * 1.16, glide: 0.08, a: 0.012, d: 0.13, vol: 0.10 + 0.012 * i, type: 'sawtooth', lp: 620, lp2: 300, pan }); clack(at + 0.02, 150 + 14 * i, 0.10 + 0.02 * i, pan);
    }
  };
  // …лопнула: звенья сыплются, механизм ухает вниз
  A.chainSnap = pan => {
    if (!A.ready || !gate('chainSnap', 0.8)) return;
    const t = ctx.currentTime;
    noise({ f: 900, f2: 300, q: 1, d: 0.14, vol: 0.55, pan }); clack(t, 320, 0.5, pan); tone({ f: 190, f2: 46, glide: 0.12, d: 0.3, vol: 0.5, pan });
    for (let i = 0; i < 12; i++) clack(t + 0.06 + i * 0.05 + Math.random() * 0.03, 230 + Math.random() * 90, 0.20 - 0.013 * i, pan + (Math.random() - 0.5) * 0.5);
    tone({ t: t + 0.05, f: 260, f2: 82, glide: 0.4, a: 0.05, d: 0.42, vol: 0.13, type: 'triangle', lp: 800, pan });
  };
  // Сердце поймало: глухой толчок, шестерни брякнули, и гул держит механизм в воздухе
  A.caught = pan => {
    if (!A.ready || !gate('caught', 0.8)) return;
    const t = ctx.currentTime;
    tone({ f: 128, f2: 40, glide: 0.22, d: 1.0, vol: 0.62, pan }); noise({ ft: 'lowpass', f: 260, f2: 900, q: 0.6, a: 0.05, d: 0.8, vol: 0.3, pan });
    for (let i = 0; i < 7; i++) clack(t + 0.03 + i * 0.045, 240 - 16 * i, 0.30 - 0.035 * i, pan + (Math.random() - 0.5) * 0.4);
    [110, 164.8, 220.6].forEach((f, i) => tone({ t: t + 0.08, f: f * 0.94, f2: f, glide: 0.7, a: 0.35, d: 2.1, vol: 0.10 - 0.02 * i, type: 'triangle', lp: 700, pan: pan + (i - 1) * 0.3 }));
  };
  // Мяч крутнул ключ: собачка протрещала, пружина звякнула
  A.keyHit = pan => {
    if (!A.ready || !gate('keyHit', 0.12)) return;
    const t = ctx.currentTime;
    noise({ f: 620, f2: 300, q: 1.2, d: 0.09, vol: 0.32, pan }); tone({ f: 165, f2: 92, glide: 0.08, d: 0.2, vol: 0.34, type: 'triangle', lp: 900, pan });
    for (let i = 0; i < 9; i++) clack(t + 0.02 + 0.5 * (1 - (1 - i / 9) ** 0.6), 250 - 9 * i, 0.30 - 0.025 * i, pan);
    tine(A.note(3), 0.15, pan, 1.0, t + 0.01); tine(A.note(5), 0.11, pan, 1.1, t + 0.12);
  };
  // Финал: музыка садится, как пластинка, которую остановили, — и тишина
  A.sink = pan => {
    if (!A.ready || !gate('sink', 1)) return;
    AK.Orchestra.water(1, 1.1); AK.Orchestra.spin(-16, 1.1);
    AK.Music.still('dawn');
    [220, 261.6, 329.6].forEach(f => tone({ f, f2: f / 9, glide: 1.4, a: 0.02, d: 1.45, vol: 0.09, type: 'triangle', lp: 1300, lp2: 120, pan }));
    noise({ ft: 'lowpass', f: 1200, f2: 60, q: 0.7, a: 0.1, d: 1.4, vol: 0.24, pan });
  };
  // …и всё возвращается: удар, волна света, тот же танец в мажоре
  A.bloom = pan => {
    if (!A.ready || !gate('bloom', 1)) return;
    const t = ctx.currentTime;
    AK.Music.event('dawn');
    tone({ f: 90, f2: 26, glide: 0.9, d: 1.8, vol: 0.55, pan }); noise({ ft: 'lowpass', f: 300, f2: 2200, q: 0.6, a: 0.08, d: 1.5, vol: 0.26, pan });
    for (let i = 0; i < 12; i++) goblet(A.note(i), 0.07, (i / 11 - 0.5) * 1.4, 1.4, t + 0.05 + i * 0.055);
  };
  // Гости зала (disco-guests.js). Призраки: далёкий хор на вдохе и три ноты вальса из музыкальной шкатулки
  A.ghosts = pan => {
    if (!A.ready || !gate('ghosts', 1)) return;
    const t = ctx.currentTime;
    for (const [i, s] of [0, 2, 4, 7].entries()) { const f = A.note(s) / 2; tone({ t: t + i * 0.12, f: f * 0.97, f2: f, glide: 1.4, a: 1.1, d: 2.6, vol: 0.055, type: 'triangle', lp: 900, pan: pan + (i - 1.5) * 0.3 }); }
    [4, 7, 7, 3, 6, 6].forEach((s, i) => goblet(A.note(s), i % 3 ? 0.035 : 0.06, pan, 1.1, t + 1.0 + i * 0.536));
  };
  // Пара подхватила мяч и закружила
  A.waltz = pan => {
    if (!A.ready || !gate('waltz', 0.4)) return;
    const t = ctx.currentTime;
    [0, 2, 4, 5, 7, 9].forEach((s, i) => goblet(A.note(s), 0.07, pan, 0.7, t + i * i * 0.004 + i * 0.1));
    noise({ ft: 'lowpass', f: 260, f2: 1100, q: 0.7, a: 0.4, d: 0.35, vol: 0.12, pan });
  };
  // Осьминог вынырнул
  A.surface = pan => {
    if (!A.ready || !gate('surface', 0.4)) return;
    noise({ ft: 'lowpass', f: 260, f2: 1300, q: 0.7, a: 0.12, d: 0.7, vol: 0.34, pan }); tone({ f: 62, f2: 150, glide: 0.3, a: 0.05, d: 0.5, vol: 0.3, pan });
    for (let i = 0; i < 5; i++) tone({ t: ctx.currentTime + 0.3 + i * 0.07, f: 260 + 70 * i, f2: 420 + 90 * i, glide: 0.06, a: 0.006, d: 0.07, vol: 0.07, pan });
  };
  // Рука на пластинке: way 0 — назад, 1 — вперёд, 2 — игла сорвалась
  A.scratch = (pan, way) => {
    if (!A.ready || !gate('scratch', 0.1)) return;
    const t = ctx.currentTime;
    if (way === 2) { noise({ f: 1700, f2: 260, q: 1.4, a: 0.01, d: 0.5, vol: 0.34, pan }); tone({ f: 520, f2: 70, glide: 0.4, a: 0.01, d: 0.5, vol: 0.16, type: 'triangle', lp: 1500, pan }); return; }
    noise({ t, f: way ? 420 : 1500, f2: way ? 1500 : 380, q: 1.6, a: 0.03, d: 0.18, vol: 0.62, pan });
    tone({ t, f: way ? 150 : 390, f2: way ? 390 : 140, glide: 0.16, a: 0.02, d: 0.16, vol: 0.27, type: 'triangle', lp: 1200, pan });
  };
  // Люстра качнулась: хрусталь, и скрипит крюк
  A.jingle = pan => {
    if (!A.ready || !gate('jingle', 0.3)) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 7; i++) goblet(A.note(5 + Math.floor(Math.random() * 7)), 0.03 + 0.02 * Math.random(), pan + (Math.random() - 0.5) * 0.3, 0.9, t + i * 0.055 + Math.random() * 0.04);
    tone({ t, f: 196, f2: 168, glide: 0.35, a: 0.08, d: 0.34, vol: 0.05, type: 'sawtooth', lp: 620, pan });
  };
  // …разлетелась от мяча
  A.crystal = pan => {
    if (!A.ready || !gate('crystal', 0.4)) return;
    const t = ctx.currentTime;
    noise({ f: 1700, f2: 700, q: 0.7, d: 0.22, vol: 0.3, pan }); tone({ f: 190, f2: 60, glide: 0.12, d: 0.24, vol: 0.36, pan });
    for (let i = 0; i < 14; i++) goblet(A.note(2 + i % 11), 0.075, pan + (Math.random() - 0.5) * 0.8, 1.1, t + 0.02 + i * 0.045 + Math.random() * 0.03);
  };
  // …или рухнула в воду
  A.crash = pan => {
    if (!A.ready || !gate('crash', 0.5)) return;
    const t = ctx.currentTime;
    tone({ f: 84, f2: 27, glide: 0.4, d: 0.9, vol: 0.6, pan }); noise({ ft: 'lowpass', f: 1900, f2: 170, q: 0.7, a: 0.01, d: 1.1, vol: 0.5, pan });
    for (let i = 0; i < 9; i++) goblet(A.note(9 - i), 0.06, pan + (Math.random() - 0.5) * 0.6, 0.7, t + 0.03 + i * 0.05);
  };
  // Музыка замирает на sec секунд и возвращается
  A.lull = sec => { if (A.ready) AK.Orchestra.lull(sec); };
  // Последний кристалл разбит: камень раскрывается, вступает тема пробуждения
  A.unstone = () => {
    if (!A.ready) return;
    AK.Music.event('awake');
    noise({ ft: 'lowpass', f: 120, f2: 700, a: 0.9, d: 1.1, vol: 0.3 });
    tone({ f: 48, f2: 74, glide: 1.4, a: 0.7, d: 1.2, vol: 0.26 });
  };
  // Открыл глаз: мягкая вспышка
  A.awake = () => {
    if (!A.ready) return;
    const t = ctx.currentTime, root = AK.Music.majorRoot();
    [0, 7, 12, 16, 19, 24].forEach((s, i) => goblet(mtof(root + s), 0.08, (i - 2.5) / 4, 2.2, t + i * 0.055));
    noise({ ft: 'bandpass', f: 500, f2: 1500, q: 0.6, a: 0.35, d: 0.9, vol: 0.08 });
  };

  // Что слышно прямо сейчас: часы звука за вычетом задержки вывода (по ним цветомузыка попадает в такт)
  A.now = () => (ctx ? ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0) : 0);

  A.lag = () => (ctx ? ctx.currentTime - A.now() : 0);

  // Сменилась сцена игры: меню, море, босс, головоломка… (music.js)
  A.scene = (name, o) => AK.Music.scene(name, o);
  A.still = next => AK.Music.still(next);
  // Музыка глохнет: k — насколько, 0…1
  A.muffle = k => { if (A.ready) AK.Orchestra.water(k, 0.7); };
  // Пластинку придержали: музыка садится на semi полутонов за sec секунд, и темп вместе с ней; 0 — отпустили
  A.drag = (semi, sec) => { if (A.ready) AK.Orchestra.spin(-semi, sec); };

  A.toggleMusic = () => { A.musicOn = !A.musicOn; return A.musicOn; };

  AK.A = A;
})(window.AK);
