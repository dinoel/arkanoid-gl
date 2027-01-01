'use strict';
// Шар отбивается («Последний танец», disco.js): бросает в ракетку свои зеркала, а без скорлупы — зубья шестерён. Как это выглядит —
// disco-volley-draw.js.
//
// Сначала зеркало ловит свет: луч ложится на воду, и зайчик ползёт к краю ракетки (AIM). Замер (LOCK) — и зеркало срывается и летит туда (FLY).
// Всё это — в долях вальса, и осколок долетает на сильную. Середина ракетки на это время зеркальная: попал осколок в неё — летит обратно
// и выбивает ещё одно зеркало или бьёт шестерню. Попал в край — ракетка надколота и какое-то время короче. Отошёл — зеркало ныряет и
// возвращается на своё место, а зуб тонет.
// Бросает он в тишине между событиями: сперва один осколок, потом два и три, по одному на такт.
(function (AK) {
  const { U } = AK, { clamp, TAU, lerp } = U;
  const D = AK.Disco, { N, R, PLATES, SLOTS, RHO, CORE } = D;
  const AIM = 3, SLOW = 6, LOCK = 1, FLY = 2, NEXT = 3, BACK = 1.5;              // доли вальса; SLOW — столько целится в самый первый раз; NEXT — через сколько следующий
  const FIRST = 9, CALM = 9, REST = 14, OPEN = 6, REST2 = 11, ROOM = 8;          // тишина, с: от первой дыры, после события, после броска; то же, когда скорлупы нет; после броска до события
  const MIDDLE = 0.5, EDGE = 0.76, CHASE = 3.4, CHIPPED = 8;                     // какая доля ракетки зеркальная; куда ползёт зайчик, если стоять; как быстро; сколько с ракетка потом короче
  const V = D.Volley = { AIM, SLOW, LOCK, FLY, NEXT, BACK, FIRST, CALM, REST, OPEN, REST2, ROOM, MIDDLE, EDGE, CHIPPED, now: false }; // now — с первого же удара (ссылка ?guest=volley)
  const K = () => D.kit, half = p => p.hw + p.r;

  V.start = g => { g.volley = null; g.fire = 1e9; g.salvos = 0; g.plate = 0; };
  // Что будет с осколком в точке x, если ракетка останется на месте: back — отобьёт, chip — надколет, miss — мимо
  V.fate = (G, x) => { const p = G.paddle, d = Math.abs(x - p.x) / half(p); return d <= MIDDLE ? 'back' : d <= 1.05 ? 'chip' : 'miss'; };

  // ---------- Откуда ----------
  const open = g => g.stage === 'ring', busy = (g, i) => g.volley?.shots.some(s => !s.over && (s.i === i || s.hit?.i === i));
  // Зеркало с лицевой стороны, ниже середины: край шара от этого не меняется, и прицел не врёт. Золотое он бережёт
  const facing = (g, z, low) => PLATES.filter(p => g.hp[p.id] && p.id !== g.gold && !busy(g, p.id) && (!low || p.lat < 0.1) && D.spot(g, p)[2] > z);
  // …или шестерня, что смотрит на нас
  const front = (g, z) => g.gears.filter(q => q.hp > 0 && !q.move && D.place(g, q.at)[2] > z * R * RHO * D.zoom(g));
  // Где оно сейчас: x, y — px поля, z — к зрителю
  V.source = (g, s) => {
    if (!s.gear) return D.spot(g, PLATES[s.i]);
    const [x, y, z] = D.place(g, s.gear.at);
    return [x, y + 0.8 * R * RHO * SLOTS[s.gear.at].sin * D.zoom(g), z]; // зуб на нижнем краю
  };
  function choose(g, s) {
    const { rnd } = K();
    if (open(g)) { const list = front(g, 0.55); s.gear = list.length ? rnd.pick(list) : null; return !!s.gear; }
    const list = facing(g, 70, true), any = list.length ? list : facing(g, 40, false);
    // то, что к броску окажется прямо перед нами
    const best = any.map(p => [p, Math.abs(Math.sin(p.lon + D.phi(g, 2)) - s.side * 0.25)]).sort((a, b) => a[1] - b[1]).slice(0, 4);
    s.i = best.length ? rnd.pick(best)[0].id : -1;
    return s.i >= 0;
  }

  // ---------- Где ----------
  // Осколок в полёте: дугой, всё быстрее, к нам и на воду; обратно — дугой, всё тише. u — 0…1
  V.path = (s, u) => {
    const k = u * (0.45 + 0.55 * u);
    return [lerp(s.x0, s.x, u) + 26 * s.side * Math.sin(Math.PI * u), lerp(s.y0, s.y1, k) - 26 * Math.sin(Math.PI * u) * (1 - u), lerp(s.z0, 20, u) + 60 * Math.sin(Math.PI * u)];
  };
  V.home = (g, s, u) => {
    const q = s.hit, [x, y, z] = q.gear ? D.place(g, q.gear.at) : q.i >= 0 ? D.spot(g, PLATES[q.i]) : [...D.mid(g), 0], k = 1 - (1 - u) * (1 - u);
    return [lerp(s.x, x, u) - 34 * s.side * Math.sin(Math.PI * u), lerp(s.y1, y, k), lerp(20, z, u) + 40 * Math.sin(Math.PI * u)];
  };
  // Сколько ещё долей до броска; зеркала i через t с уже не будет
  const left = (e, s) => s.at + s.aim + LOCK - e.t;
  V.torn = (g, i, t) => { const e = g.volley; return !!e && !open(g) && e.shots.some(s => !s.over && (s.hit ? s.hit.i === i && (1 - s.back) * BACK * e.beat < t : s.i === i && !s.gone && left(e, s) * e.beat < t)); };

  // ---------- Бросок ----------
  const tune = () => { const A = AK.A, c = A.ready && A.playing && A.musicOn ? AK.Music.clock(A.now()) : null; return c?.piece === 'disco' ? c : null; };
  function begin(G) {
    const g = G.disco;
    if (G.demo || g.wake || g.stage === 'hush') return;
    if (g.next === 1e9 && g.stage === 'dance') { if (V.now && g.t > 2) g.fire = g.t; else return; }       // дыр ещё нет
    if (g.now || g.stage === 'fall') { g.fire = g.t + (g.now ? CALM : OPEN); return; }
    if (g.fire === 1e9) g.fire = g.t + (open(g) ? OPEN : FIRST);
    if (G.state !== 'play' || g.t < g.fire) return;
    if (g.queue.length || g.home.length || g.inside.length || g.orbit.length) return;
    if (!open(g) && (g.left <= N * D.KEEP + 2 || g.next - g.t < 3)) return;                                 // сейчас начнётся что-то другое
    const c = tune();
    g.due = g.due || g.t;
    if (c && c.pos % 3 > 0.25 && g.t - g.due < 4) return;                                                  // ждём начала такта
    g.due = 0; g.salvos++;
    const { rnd } = K(), n = open(g) ? Math.min(3, 1 + (g.throws = (g.throws || 0) + 1)) : Math.min(3, V.now ? 3 : g.salvos), side = rnd() < 0.5 ? -1 : 1;
    const aim = g.told.volley ? AIM : SLOW;
    g.volley = { t: 0, beat: c ? 60 / c.bpm : 60 / D.BPM, shots: Array.from({ length: n }, (_, j) => ({ at: j * NEXT + (j ? aim - AIM : 0), aim: j ? AIM : aim, side: j % 2 ? -side : side, i: -1, gear: null, x: 0, on: false, still: false, gone: false, hit: null, back: 0, over: false })) };
    if (open(g)) K().tell(G, 'teeth', AK.T('IT THROWS ITS TEETH'), AK.T('The middle of the paddle sends them back too'));
    else K().tell(G, 'volley', AK.T('IT THROWS ITS MIRRORS'), AK.T('Catch the shard with the middle of the paddle, and it flies back'));
  }
  // Прицел останавливает мир, а музыку — нет: потом понемногу догоняем такт
  function rate(e) { const c = tune(); if (!c) return 1; const d = c.pos - e.t, w = d - 3 * Math.round(d / 3); return clamp(1 + 0.6 * w, 0.8, 1.25); }

  function shot(G, e, s, dt) {
    const g = G.disco, { api } = K(), p = G.paddle, u = e.t - s.at;
    if (s.over || u < 0) return;
    if (s.hit) { s.back += dt / (BACK * e.beat); if (s.back >= 1) strike(G, s); return; }
    if (!s.on) {
      s.on = true;
      if (!choose(g, s)) { s.over = true; return; }
      s.x = clamp(p.x + s.side * 230, G.L + 30, G.R - 30); api.sfx('sight', api.pan(s.x), 0);
    }
    if (s.gone) {
      if (u < s.aim + LOCK + FLY) return;
      land(G, s); return;
    }
    if (s.gear && s.gear.hp <= 0) { s.over = true; return; }                                               // шестерню выбили раньше, чем она бросила
    const heat = u < s.aim ? 0.25 + 0.35 * u / s.aim : 0.7 + 0.3 * (u - s.aim);
    if (s.gear) s.gear.hot = Math.max(s.gear.hot, heat); else g.hot[s.i] = Math.max(g.hot[s.i], heat);
    if (u < s.aim) { // ползёт за ракеткой: стоишь — придёт под самый край. К стене не жмётся: и там его можно взять серединой
      const w = half(p), to = clamp(p.x + s.side * EDGE * w, G.L + 0.7 * w, G.R - 0.7 * w);
      s.x += (to - s.x) * (1 - Math.exp(-dt * CHASE)); return;
    }
    if (!s.still) { s.still = true; api.sfx('sight', api.pan(s.x), 1); }
    if (u < s.aim + LOCK) return;
    [s.x0, s.y0, s.z0] = V.source(g, s); s.gone = true; s.y1 = p.y - p.r;
    api.sparks(s.x0, s.y0, 8, s.gear ? [1, 0.6, 0.28] : [0.86, 0.93, 1], 260);
    if (!s.gear) K().out(G, s.i, 'belt'); else g.shake = Math.min(1, g.shake + 0.4);
    api.sfx('fling', api.pan(s.x0), s.gear ? 1 : 0);
  }
  function land(G, s) {
    const g = G.disco, { api, rnd } = K(), p = G.paddle, seen = V.fate(G, s.x), how = seen === 'chip' && G.state !== 'play' ? 'miss' : seen, y = p.y - p.r, warm = s.gear ? [1, 0.6, 0.28] : [0.8, 0.95, 1];
    s.y1 = y;                                                                                              // мяч потерян и ждёт подачи — край не ломается
    if (how === 'back') {
      s.hit = target(G, s); s.back = 0;
      G.score += 150; api.popup(s.x, 150, 1, [0.6, 0.95, 1], y - 26);
      api.sparks(s.x, y, 14, warm, 420); api.wave(s.x, y, 90, true); api.shake(2); p.vy += 70;
      api.sfx('parry', api.pan(s.x), s.gear ? 1 : 0);
      return;
    }
    s.over = true;
    if (how === 'chip') {
      api.chop(s.x, CHIPPED);
      for (let k = 0; k < 5; k++) K().chip(g, s.x + rnd.range(-8, 8), y, -Math.PI / 2 + s.side * 0.5, 7);
      K().tell(G, 'chip', AK.T('THE PADDLE IS CHIPPED'), AK.T('It is shorter for a while. Only the middle can take a shard'));
      return;
    }
    const surf = G.surfAt(clamp(s.x, G.L, G.R));
    if (s.gear) g.fly.push({ x: s.x, y: surf - 1, z: 20, vx: -14 * s.side, vy: 170, w: rnd.range(-4, 4), wa: rnd() * TAU, a: rnd() * TAU, s: 9, form: 0.62, t: 0, max: 4.5, wet: false, gold: false, metal: true });
    else g.home.push({ i: s.i, t: -0.4, x: s.x, y: surf });                                                   // нырнуло — и сейчас вынырнет
    if (AK.Water.on) AK.Water.splash(s.x, surf, 0.6, 16);
    api.sfx('fling', api.pan(s.x), 2);
  }
  // Куда отлетит: в целое место шара или по шестерне, которая едва держится
  function target(G, s) {
    const g = G.disco, { rnd } = K();
    if (open(g)) { const list = front(g, 0.5).sort((a, b) => a.hp - b.hp); return { i: -1, gear: list.length ? rnd.pick(list.slice(0, 3)) : null }; }
    const list = facing(g, 60, false);
    return { i: list.length ? rnd.pick(list).id : -1, gear: null };
  }
  function strike(G, s) {
    const g = G.disco, { api } = K(), q = s.hit, [x, y] = V.home(g, s, 1);
    s.over = true;
    G.score += 500; api.popup(x, 500, 1, [0.7, 0.95, 1], y);
    api.sparks(x, y, 16, s.gear ? [1, 0.6, 0.28] : [0.86, 0.95, 1], 380); api.wave(x, y, 110, false); api.shake(3); g.shake = Math.min(1, g.shake + 0.5);
    if (q.gear) { if (q.gear.hp > 0) K().hurt(G, q.gear, 1, x, y, null); return; }
    if (q.i < 0) { api.sfx('cog', api.pan(x), 3); return; }                                                // целого впереди нет — звякнул по механизму
    if (g.hp[q.i]) K().out(G, q.i, 'hit');
    for (const j of PLATES[q.i].near) K().crack(G, j);
    api.sfx('mirror', api.pan(x), 1);
  }

  V.step = (G, dt) => {
    const g = G.disco, e = g.volley;
    g.plate += ((e ? 1 : 0) - g.plate) * (1 - Math.exp(-dt * 7));
    if (!e) { begin(G); return; }
    e.t += dt / e.beat * rate(e);
    for (const s of e.shots) shot(G, e, s, dt);
    if (!e.shots.every(s => s.over)) return;
    g.volley = null; g.fire = g.t + (open(g) ? REST2 : REST);
    if (!open(g)) g.next = Math.max(g.next, g.t + ROOM);
  };
})(window.AK);
