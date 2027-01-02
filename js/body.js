'use strict';
// Путешествие внутрь тела живого корабля («Инкубатор», fleet.js tour). Снизу вверх — шесть частей, в каждой одно своё правило:
//   кожа (skin)      — знакомство: органы висят на пуповинах;
//   желудок (stomach) — спазм (cramp): стенка вздувается горбом то слева, то справа, и органы съезжают от неё — и остаются на новых местах, так
//     что ходы между ними всё время другие. Надорванную пуповину спазм надрывает ещё: сам он не рвёт ничего, но начатое доделывает;
//   кладка (brood)   — яйца зреют на глазах. Не разбил вовремя — вылупилась личинка: слепая, белая, ползёт по стене к ближайшей ране и заживляет
//     её. Мяч давит её на лету, не меняя пути;
//   лёгкие (lungs)   — темно. Корабль дышит: вдох заворачивает мяч к лёгким, выдох гонит вниз, к ракетке. Куда дует, видно по пылинкам; на вдохе
//     лёгкие светятся сами, от удара вспыхивают и освещают всё вокруг. Дыхание — то же, что в музыке (flesh.js F.pulse);
//   сердце (heart)   — бьётся и поёт; мозг (brain) — нервы.
// Часть кончается, когда от её органов осталось меньше половины (сердце — когда вырвано красное ядро или сорвано всё); назад корабль не пускает. Какая сейчас — G.mine.body.zone. Вид — body-draw.js и flesh-gl.js.
(function (AK) {
  const { U } = AK, { clamp, lerp, TAU, smooth } = U, rand = (a, b) => a + (b - a) * Math.random();
  const ZONES = ['skin', 'stomach', 'brood', 'lungs', 'heart', 'brain'];
  const FIRST = 4.5, REST = [9, 12.5];                                   // спазм, с: первый, потом пауза от и до
  const WARN = 1.5, PUSH = 0.8, EASE = 1.7;                              // стены напряглись, вздулись, отпустило
  const REACH = 168, NEAR = 340, NUDGE = 46, TEAR = 2;                   // px: докуда достаёт горб; какие органы двигает (по высоте); самое малое смещение; сколько ударов надорванной пуповине
  const HALF = 0.45;                                                     // какая доля органов ещё держит нас в этой части
  const RIPE = [6, 3.2], LATE = 0.8, MOST = 4;                          // яйцо: первое созреет через столько с, каждое следующее — ещё через столько; с этой доли дрожит; личинок разом
  const CRAWL = 34, TURN = 2.1, KNIT = 1.35, FULL = 4, LOST = 12;        // личинка: px/с, рад/с, с на один удар раны; столько залечит — и зароется; столько с ищет, если лечить нечего
  const PULL = 1.25, BLOW = 1.0, CALM_Y = [700, 540];                    // дыхание: рад/с — как быстро заворачивает мяч; у ракетки ветра нет, выше — в полную силу
  const B = AK.Body = { ZONES, MOST, REACH, LATE, WARN, PUSH, EASE, from: null }; // from — { ship, zone }: с какой части начать первый корабль (ещё раз после проигрыша)
  // Проиграли на корабле m — откуда продолжить; из кожи и с обычного корабля — с начала
  B.saved = m => (m && m.body && m.body.zone !== 'skin' ? { ship: m.name, zone: m.body.zone } : null);
  const fresh = () => ({ zone: 'skin', kind: 0, t: 0, side: Math.random() < 0.5 ? 1 : -1, cramp: { phase: 'rest', t: 0, wait: FIRST, amp: 0, tense: 0, y: 300, n: 0 }, larvae: [], motes: [], eggs: null, full: [], flow: 0, sigh: 0, inhale: 0 });
  // Корабль m уже разложен на ярусы: где какая часть (координаты корабля; top — верхняя граница, последняя — без конца)
  B.start = m => {
    m.body = AK.Fleet.KINDS[m.name].tour ? fresh() : null; if (!m.body) return;
    let y = m.top; m.body.zones = m.tiers.map(t => { const bot = y; y -= t.h; return { zone: t.zone, kind: ZONES.indexOf(t.zone), top: y, bot }; }); m.body.zone = m.tiers[0].zone; m.body.kind = ZONES.indexOf(m.body.zone); m.body.hello = m.body.kind > 0;
  };
  const hanging = m => m.pods.filter(q => (q.mode === 'hang' || q.mode === 'creak') && q.bricks.some(k => k.alive));
  const mid = (q, m) => q.y + q.dy + m.scroll;
  const NAME = { stomach: () => [AK.T('THE STOMACH'), AK.T('It cramps: organs slide, torn cords snap')], brood: () => [AK.T('THE BROOD'), AK.T('Smash the eggs before they hatch')], lungs: () => [AK.T('THE LUNGS'), AK.T('Dark inside. The breath pulls the ball')], heart: () => [AK.T('THE HEART'), AK.T('It sings to its brood. Tear it out')], brain: () => [AK.T('THE BRAIN'), AK.T('The heart is gone, yet it still thinks')] };
  B.title = zone => (NAME[zone] ? NAME[zone]()[0] : AK.T('THE SKIN'));

  // ---------- Где мы ----------
  function travel(G, m, o, api) {
    const left = {}; for (const q of hanging(m)) { let n = 0; for (const k of q.bricks) if (k.alive) n++; left[q.tier] = (left[q.tier] || 0) + n; } let low = 0;
    for (; low < m.tiers.length - 1 && low < m.laid; low++) { let n = left[low] || 0; if (m.tiers[low].zone === 'heart') n = hanging(m).some(q => q.tier === low && q.bricks.some(k => k.alive && k.flesh === 'heart')) ? 1 : 0; o.full[low] = Math.max(o.full[low] || 0, n); if (n > HALF * o.full[low]) break; }
    const at = ZONES.indexOf(m.tiers[low].zone); if (at <= o.kind) return;
    o.kind = at; o.zone = ZONES[at]; o.t = 0; o.cramp.phase = 'rest'; o.cramp.t = 0; o.cramp.wait = FIRST; if (!G.demo) api.say(...NAME[o.zone]()); api.sfx('gullet', 0);
  }

  // ---------- Спазм ----------
  function cramp(G, m, o, dt, api) {
    const c = o.cramp, on = o.zone === 'stomach' && m.phase === 'ship'; c.t += dt;
    if (c.phase === 'rest') {
      c.amp = Math.max(0, c.amp - dt * 2); c.tense = Math.max(0, c.tense - dt);
      if (!on || c.t < c.wait || G.state !== 'play') return; const list = hanging(m).filter(q => q.zone === 'stomach' && mid(q, m) > G.T + 60); if (!list.length) return;
      c.phase = 'warn'; c.t = 0; c.n++; o.side = -o.side; c.y = list.reduce((s, q) => s + mid(q, m), 0) / list.length; api.sfx('cramp', -o.side * 0.7);
    } else if (c.phase === 'warn') { c.tense = Math.min(1, c.t / WARN); c.amp = 0.24 * smooth(c.t / WARN) * (1 + 0.10 * Math.sin(c.t * 31)); if (c.t >= WARN) { c.phase = 'push'; c.t = 0; c.torn = false; shove(G, m, o, api); } } else if (c.phase === 'push') {
      c.amp = lerp(0.24, 1, 1 - (1 - Math.min(1, c.t / PUSH)) ** 3); slide(G, m, dt); if (!c.torn && c.t > PUSH * 0.55) { c.torn = true; strain(G, m, c, api); } if (c.t >= PUSH) { c.phase = 'ease'; c.t = 0; }
    } else { c.amp = 1 - smooth(Math.min(1, c.t / EASE)); c.tense = c.amp * 0.6; slide(G, m, dt); if (c.t >= EASE) { c.phase = 'rest'; c.t = 0; c.wait = rand(...REST); } }
  }
  // Горб на высоте y достаёт на столько px от своей стенки
  B.hump = (c, y) => REACH * c.amp * Math.exp(-((Math.abs(y - c.y) / 150) ** 2.4));
  const caught = (G, m, c) => hanging(m).filter(q => Math.abs(mid(q, m) - c.y) < NEAR && mid(q, m) > G.T - 40);
  function shove(G, m, o, api) {
    const c = o.cramp; G.shake = Math.min(G.shake + 5, 16); api.sfx('squelch', -o.side * 0.6);
    for (const q of caught(G, m, c)) { const edge = o.side > 0 ? q.x + q.dx - q.hw - G.L : G.R - q.x - q.dx - q.hw, full = REACH * Math.exp(-((Math.abs(mid(q, m) - c.y) / 150) ** 2.4)); q.slide = o.side * clamp(full - edge + 10, NUDGE, 120); q.pace = Math.abs(q.slide) / PUSH; for (const k of q.bricks) if (k.alive) AK.Flesh.jolt(k, 0.10, -o.side, 0); }
  }
  function slide(G, m, dt) { for (const q of hanging(m).filter(q => q.slide).sort((a, b) => (b.x + b.dx - a.x - a.dx) * Math.sign(a.slide))) { const d = Math.sign(q.slide) * Math.min(Math.abs(q.slide), q.pace * dt); if (AK.Pods.slide(G, q, d)) q.slide = Math.abs(q.slide - d) < 0.3 ? 0 : q.slide - d; else q.slide = 0; } }
  // Целую пуповину спазм не трогает, а надорванную рвёт дальше
  function strain(G, m, c, api) { for (const q of caught(G, m, c)) for (const k of q.beams) if (k.alive && k.hp < k.maxHp) api.hurt(k, k.hp / k.maxHp < 0.34 ? TEAR + 1 : TEAR, k.x + rand(-6, 6), k.y + rand(-0.4, 0.4) * k.ey, 0, 160, 0, 1, null); }

  // ---------- Яйца и личинки ----------
  const q1 = () => (AK.G.big ? 1.3 : 1);
  function ripen(G, m, o, dt, api) {
    if (o.kind < 1) return; // зреть начинают, как только показались из-за желудка
    if (!o.eggs) { if (!m.pods.some(q => q.zone === 'brood')) return; o.eggs = G.bricks.filter(k => k.alive && k.flesh === 'egg' && k.pod?.zone === 'brood'); for (let i = o.eggs.length; i-- > 1;) { const j = Math.floor(Math.random() * (i + 1)); [o.eggs[i], o.eggs[j]] = [o.eggs[j], o.eggs[i]]; } o.eggs.forEach((k, i) => { k.due = RIPE[0] + RIPE[1] * i; k.ripe = 0; }); }
    for (const k of o.eggs) {
      if (!k.alive || k.ghost || k.y < G.T + 10) continue; const was = k.ripe; k.ripe = Math.min(1, k.ripe + dt / k.due);
      if (k.ripe > LATE) { if (was <= LATE) api.sfx('peep', api.pan(k.x), 0.5); if (Math.random() < dt * 5) AK.Flesh.jolt(k, 0.10, rand(-1, 1), rand(-1, 1)); }
      if (k.ripe >= 1 && o.larvae.length < MOST) hatch(G, m, o, k, api);
    }
  }
  function hatch(G, m, o, k, api) {
    k.hatched = true; api.smash(k, 0, -40); api.sfx('hatch', api.pan(k.x)); const y = k.y - m.scroll, a = rand(0.3, Math.PI - 0.3);
    o.larvae.push(larva(k.x, y, a)); if (o.larvae.length && !o.told && !G.demo) { o.told = true; api.say(AK.T('A LARVA'), AK.T('The larva crawls to the wounds and heals them. Crush it')); }
  }
  const SEG = 12, GAP = 5.2;
  const larva = B.larva = (x, y, a) => { const s = q1(), p = []; for (let i = 0; i < SEG; i++) p.push([x - Math.cos(a) * i * GAP * s * 0.3, y - Math.sin(a) * i * GAP * s * 0.3]); return { x, y, a, t: 0, age: 0, n: Math.random(), s, path: p, goal: null, mode: 'crawl', knit: 0, done: 0, idle: 0, sink: 0 }; };
  // Рана, до которой ближе всего; пуповины им милее: без них орган упадёт
  const wounded = (G, m, l) => { let best = null, d0 = 1e9; for (const k of G.bricks) { if (!k.alive || !k.flesh || k.boss || k.ghost || !(k.hp < k.maxHp) || k.y < G.T + 14 || (k.pod && k.pod.mode !== 'hang')) continue; const d = Math.hypot(k.x - l.x, k.y - m.scroll - l.y) * (k.tissue === 'cord' ? 0.6 : 1) + ((AK.G.mine.body.larvae.some(o => o !== l && o.goal === k)) ? 160 : 0); if (d < d0) { d0 = d; best = k; } } return best; };
  function crawl(G, m, o, dt, api) {
    for (const l of o.larvae) {
      l.t += dt; l.age += dt; const sy = m.scroll; if (l.mode === 'dig') { l.sink += dt / 0.9; continue; }
      if (m.phase !== 'ship' || l.y + sy > G.paddle.y - 30) { l.mode = 'dig'; continue; }
      if (!l.goal || !l.goal.alive || !(l.goal.hp < l.goal.maxHp) || l.goal.pod?.mode !== 'hang') { l.goal = wounded(G, m, l); l.knit = 0; l.mode = 'crawl'; }
      const k = l.goal; l.idle = k ? 0 : l.idle + dt; if (l.idle > LOST) { l.mode = 'dig'; continue; }
      let pace = CRAWL * l.s * (0.62 + 0.38 * Math.sin(l.t * 7.5 + l.n * 9)), want = l.a + 1.3 * Math.sin(l.t * 0.9 + l.n * 20) * dt * 3;
      if (k) {
        const w = k.wounds?.at(-1), [wx, wy] = w ? AK.Flesh.at(k, w[0], w[1]) : [k.x, k.y], dx = wx - l.x, dy = wy - sy - l.y, d = Math.hypot(dx, dy); want = Math.atan2(dy, dx) + 0.55 * Math.sin(l.t * 3.1 + l.n * 9) * Math.min(1, d / 60);
        if (d < 9 * l.s) { // на ране: свернулась и штопает
          if (l.mode !== 'knit') { l.mode = 'knit'; l.knit = 0; } pace = 0; want = l.a + 2.4; l.knit += dt / KNIT; AK.Gore.knit(k.pod, l.x, l.y, dt); l.x += dx * Math.min(1, dt * 3); l.y += dy * Math.min(1, dt * 3);
          if (l.knit >= 1) { l.knit = 0; k.hp = Math.min(k.maxHp, k.hp + 1); k.wounds?.pop(); k.healed = 1; AK.Flesh.jolt(k, 0.05); api.sfx('knit', api.pan(k.x)); if (++l.done >= FULL) { l.mode = 'dig'; continue; } }
        } else if (l.mode === 'knit' && d > 26 * l.s) l.mode = 'crawl';
      } else if (l.x < G.L + 40 || l.x > G.R - 40 || l.y + sy < G.T + 40) want = Math.atan2(300 - sy - l.y, 360 - l.x);
      const da = Math.atan2(Math.sin(want - l.a), Math.cos(want - l.a)); l.a += clamp(da, -TURN * dt * (l.mode === 'knit' ? 2 : 1), TURN * dt * (l.mode === 'knit' ? 2 : 1)); l.x = clamp(l.x + Math.cos(l.a) * pace * dt, G.L + 8, G.R - 8); l.y += Math.sin(l.a) * pace * dt;
      if (k && k.pod && l.mode === 'knit') { l.x += k.pod.vx * dt; l.y += k.pod.vy * dt; } trail(l);
      for (const b of G.balls) if (!b.stuck && !b.grip && hitBy(l, b.x, b.y - sy, b.r)) { squash(G, l, sy, b.vx, b.vy, api); break; }
      for (const w of G.waves) if (w.t < dt * 1.5 && Math.hypot(w.x - l.x, w.y - sy - l.y) < w.r * 0.6) squash(G, l, sy, 0, 0, api);
    }
    o.larvae = o.larvae.filter(l => !l.dead && l.sink < 1);
  }
  // Тело тянется за головой: звенья держатся на одном расстоянии, при беге сжимаются волной
  function trail(l) { const p = l.path; p[0] = [l.x, l.y]; for (let i = 1; i < p.length; i++) { const g = GAP * l.s * (1 + 0.24 * Math.sin(l.t * 7.5 - i * 0.9 + l.n * 9)), dx = p[i][0] - p[i - 1][0], dy = p[i][1] - p[i - 1][1], d = Math.hypot(dx, dy) || 1e-3; if (d > g) p[i] = [p[i - 1][0] + dx / d * g, p[i - 1][1] + dy / d * g]; } }
  B.trail = trail;
  const hitBy = (l, x, y, r) => l.path.some(([a, b], i) => i % 2 === 0 && Math.hypot(a - x, b - y) < r + 6.5 * l.s);
  function squash(G, l, sy, vx, vy, api) { if (l.dead) return; l.dead = true; AK.Flesh.spill(G, l.x, l.y + sy, 12, 0.6, vx, vy, 3); api.sfx('squash', api.pan(l.x)); api.reward(l.x, l.y + sy, 150); }

  // ---------- Дыхание ----------
  // Поток воздуха сейчас, −1…1: больше нуля — вдох. ahead — через столько секунд
  const air = (ahead = 0) => { const p = AK.Flesh.pulse; return Math.sin(Math.PI * ((p.at ?? 0) + ahead / 2.105)); };
  const lungs = m => m.pods.find(q => q.name === 'lungs' && (q.mode === 'hang' || q.mode === 'creak') && q.bricks.some(k => k.alive));
  B.windy = G => !!(G.mine?.body?.sigh > 0 && G.mine.phase === 'ship');
  // Завернуть мяч b дыханием за h с. ahead — для прицела: что будет через столько секунд
  B.turn = (G, b, h, ahead = 0) => {
    const m = G.mine, o = m && m.body; if (!o || m.phase !== 'ship') return false; const c = o.cramp; let bent = false;
    if (c.amp > 0.3 && !ahead && c.phase === 'push') { const x = o.side > 0 ? b.x - G.L : G.R - b.x, r = B.hump(c, b.y); if (x < r + b.r) { b.vx += o.side * 2600 * h; bent = true; } } // горб толкает и мяч
    if (!(o.sigh > 0) || b.pierce > 0) return bent; const q = o.lung; if (!q) return bent;
    const f = air(ahead) * o.sigh * smooth(clamp((CALM_Y[0] - b.y) / (CALM_Y[0] - CALM_Y[1]), 0, 1)); if (Math.abs(f) < 0.02) return bent;
    const dx = q.x + q.dx - b.x, dy = mid(q, m) - b.y, a = Math.atan2(b.vy, b.vx), want = f > 0 ? Math.atan2(dy, dx) : Math.atan2(Math.abs(dy) + 160, -dx * 0.45), d = Math.atan2(Math.sin(want - a), Math.cos(want - a)), w = clamp(d, -1, 1) * Math.abs(f) * (f > 0 ? PULL : BLOW) * h, cs = Math.cos(w), sn = Math.sin(w), vx = b.vx; b.vx = vx * cs - b.vy * sn; b.vy = vx * sn + b.vy * cs; return true;
  };
  function breathe(G, m, o, dt, api) {
    const q = lungs(m), on = o.zone === 'lungs' && q && m.phase === 'ship' ? 1 : 0; o.lung = q || o.lung; o.sigh = clamp(o.sigh + (on ? dt / 1.5 : -dt / 0.8), 0, 1); const was = o.flow; o.flow = air() * o.sigh; o.inhale = o.sigh * Math.max(0, 0.5 + 0.5 * AK.Flesh.pulse.breath);
    if (o.sigh > 0.5 && !AK.Flesh.pulse.sung && was <= 0 !== o.flow <= 0) api.sfx('bellows', 0, o.flow > 0 ? 1 : 0);
    if (q) for (const k of q.bricks) if (k.alive && k.tissue === 'air') { k.air = o.inhale; if (G.dark) k.glow = Math.max(k.glow || 0, 0.55 * o.inhale ** 1.5); k.lamp = Math.max(0, (k.lamp || 0) - dt / 1.6); if (k.lamp > 0 && G.dark) for (const e of G.bricks) if (e.alive) { const d = Math.hypot(e.x - k.x, e.y - k.y); if (d < 330) e.glow = Math.max(e.glow || 0, k.lamp * (1 - d / 330)); } }
    // пылинки: видно, куда дует
    const n = o.sigh > 0 ? 46 : 0; while (o.motes.length < n) o.motes.push({ x: rand(G.L, G.R), y: rand(G.T, 900), vx: 0, vy: 0, p: Math.random(), t: Math.random() * 3 }); if (!n && o.motes.length) o.motes.length = 0;
    if (o.lung) for (const s of o.motes) { s.t += dt; const dx = o.lung.x + o.lung.dx - s.x, dy = mid(o.lung, m) - s.y, d = Math.hypot(dx, dy) || 1, f = o.flow * (150 + 110 * s.p); s.vx += ((o.flow > 0 ? dx / d : -dx / d * 0.5) * Math.abs(f) + 14 * Math.sin(s.t * 1.7 + s.p * 9) - s.vx) * dt * 4; s.vy += ((o.flow > 0 ? dy / d : 0.9) * Math.abs(f) + 9 * Math.cos(s.t * 1.3 + s.p * 7) - s.vy) * dt * 4; s.x += s.vx * dt; s.y += s.vy * dt; if (d < 46 || s.y > 930 || s.x < G.L - 20 || s.x > G.R + 20 || s.y < G.T - 20) { s.x = rand(G.L, G.R); s.y = o.flow > 0 ? rand(520, 920) : rand(G.T, 420); s.vx = s.vy = 0; s.t = 0; } }
  }

  B.step = (G, dt, api) => {
    const m = G.mine, o = m.body; if (!o) return;
    o.t += dt; if (o.hello && G.state === 'play') { o.hello = false; if (!G.demo) api.say(...NAME[o.zone]()); }
    if (m.phase === 'ship' && G.state !== 'over') travel(G, m, o, api);
    cramp(G, m, o, dt, api); ripen(G, m, o, dt, api); if (o.larvae.length) crawl(G, m, o, dt, api); breathe(G, m, o, dt, api);
    for (const k of G.bricks) if (k.healed > 0) k.healed = Math.max(0, k.healed - dt * 1.4);
  };
  // Темно ли: в лёгких света нет
  B.dark = m => !!(m.body && m.body.zone === 'lungs' && m.phase === 'ship');
})(window.AK);
