'use strict';
// Рыбки-помощницы «Классики»: кто они, кто уже спасён и какие две плывут с игроком на этом уровне. Сами рыбки —
// fish.js и fish-top.js, общие для всех их дела — pals.js; здесь — чем они отличаются и как попадают в стаю.
//
// Каждая всё время понемногу помогает по-своему, а наевшись самородков (FEED в game.js) — применяет сильный приём:
//   keeper  — спасает последний мяч и отдыхает REST с; приём — ловит все мячи подряд;
//   courier — приносит упущенные бонусы; приём — выкапывает со дна два новых;
//   bubble  — пускает пузырь, мяч в нём опускается медленно; приём — пузырь за пузырём;
//   jet     — изредка бьёт струёй по кирпичу; приём — бьёт без остановки;
//   puffer  — с ней ракетка шире; приём — раздувается и отбивает мячи боками;
//   fire    — иногда поджигает мяч; приём — горят все мячи;
//   fry     — один малёк на уровень; приём — трое сразу.
// Две первые с игроком с начала, остальных держат в плену первые пять боссов: пленница висит рядом с боссом в пузыре,
// а победили — пузырь падает в море (G.cage). На кораблях и в головоломках ролей нет: там рыбки как раньше.
(function (AK) {
  const { U } = AK;
  const { clamp, TAU, lerp } = U;
  const L = 16, RX = 704;
  // time — сколько длится приём, с; power — какой силой из pals.js он сделан; coat — окраска: спина, бок, брюхо, плавники
  // (нет — золотая или серебристая из fish.js); glow — цвет свечения
  const ROLES = {
    keeper: { name: 'Keeper', own: 'Saves your last ball, then rests', strong: 'Catches every ball', time: 14, glow: [1, 0.62, 0.15], mini: [[0.8, 0.3, 0.03], [1, 0.52, 0.1], [1, 0.5, 0.14]] },
    courier: { name: 'Courier', own: 'Brings back the bonuses you miss', strong: 'Digs up two bonuses', time: 5, glow: [0.45, 0.75, 1],
      coat: [[0.25, 0.36, 0.52], [0.68, 0.79, 0.93], [0.93, 0.96, 1], [0.32, 0.62, 1]] },
    bubble: { name: 'Bubble', own: 'Blows a bubble: the ball falls slowly in it', strong: 'Bubble after bubble', time: 14, power: 'slow', glow: [0.2, 1, 0.65],
      coat: [[0.02, 0.33, 0.32], [0.1, 0.76, 0.62], [0.72, 1, 0.84], [0.08, 0.95, 0.6]] },
    jet: { name: 'Squirt', own: 'Shoots water at the bricks', strong: 'Shoots without a break', time: 10, power: 'laser', glow: [1, 0.3, 0.6],
      coat: [[0.42, 0.03, 0.26], [1, 0.32, 0.58], [1, 0.82, 0.88], [1, 0.16, 0.46]] },
    puffer: { name: 'Puffer', own: 'Makes the paddle wider', strong: 'Puffs up and bounces the balls back', time: 14, power: 'expand', glow: [0.35, 0.6, 1],
      coat: [[0.44, 0.27, 0.04], [0.98, 0.8, 0.2], [1, 0.97, 0.8], [0.16, 0.46, 1]] },
    fire: { name: 'Blaze', own: 'Sets the ball on fire now and then', strong: 'All the balls burn', time: 7, power: 'fire', glow: [1, 0.25, 0.04],
      coat: [[0.13, 0.02, 0.04], [0.74, 0.07, 0.03], [1, 0.46, 0.06], [1, 0.36, 0.02]] },
    fry: { name: 'Small Fry', own: 'One baby fish saves one ball', strong: 'Three babies at once', time: 3, power: 'multi', glow: [0.75, 0.45, 1],
      coat: [[0.2, 0.08, 0.5], [0.6, 0.38, 1], [0.93, 0.86, 1], [0.82, 0.36, 1]] },
  };
  const ORDER = Object.keys(ROLES), START = 2, PAIR = 2;
  const REST = 25;               // с: вратарь отдыхает после спасения
  const Shoal = AK.Shoal = {
    ROLES, ORDER, PAIR, REST, START,
    have: ORDER.slice(0, START), pick: ORDER.slice(0, PAIR),
    only: undefined,             // для проверок и ссылки ?fish=: своя пара; null — рыбки без ролей, как на кораблях
  };
  let api = null;
  Shoal.init = a => { api = a; };
  // Кого держит босс моря sea (с единицы) и сколько боссов позади у того, кто дошёл до уровня level
  Shoal.captive = sea => ORDER[START + sea - 1] || null;
  Shoal.open = level => { const past = Array.from({ length: Math.floor((level - 1) / AK.Seas.STAGES) }, (_, k) => Shoal.captive(AK.Seas.id(k))); return ORDER.filter((r, i) => i < START || past.includes(r)); };
  Shoal.has = role => Shoal.have.includes(role);
  // Спасена: true — впервые
  Shoal.add = role => {
    if (!ROLES[role] || Shoal.has(role)) return false;
    Shoal.have = ORDER.filter(r => r === role || Shoal.has(r));
    return true;
  };
  // Кто дошёл до уровня level, у того боссы до него побеждены: их пленницы — в стае
  Shoal.reach = level => Shoal.open(level).filter(Shoal.add);
  // Выбрать рыбку: она встаёт на место той, что выбрана раньше
  Shoal.choose = role => {
    if (!Shoal.has(role) || Shoal.pick.includes(role)) return;
    Shoal.pick = [...Shoal.pick.slice(1 - PAIR), role];
  };
  // Из сохранения: только то, что бывает
  Shoal.load = s => {
    if (Array.isArray(s?.have)) s.have.forEach(Shoal.add);
    const pick = Array.isArray(s?.pick) ? [...new Set(s.pick)].filter(Shoal.has) : [];
    if (pick.length === PAIR) Shoal.pick = pick;
  };
  Shoal.data = () => ({ have: Shoal.have, pick: Shoal.pick });
  const pair = G => (!G.sea || Shoal.only === null ? [] : Shoal.only || Shoal.pick);

  // Новый уровень: рыбкам — роли (первая выбранная видна сбоку), боссу — пленница, если её ещё не спасли
  Shoal.start = G => {
    const p = pair(G);
    G.fishes.forEach((f, i) => {
      const role = p[G.fishes.length - 1 - i] || null;
      if (f.role !== role) { f.role = role; f.food = f.fed = 0; f.rest = 0; if (G.levelTime > 0) f.flare = 1; }
      if (role) { f.left = 0; f.power = null; f.gifts = 0; f.laid = false; f.fireCd = 6; f.jetCd = role === 'jet' ? 5 : 1.5; f.bubCd = 4; }
    });
    const who = p.length && G.boss && G.sea.lap === 0 ? Shoal.captive(G.sea.sea) : null;
    G.cage = who && !Shoal.has(who) ? { role: who, t: 0, x: 360, y: -60, vx: 0, vy: 0, ph: Math.random() * TAU, a: 0, free: 0, out: 0 } : null;
  };

  // ---------- Пленница ----------
  // Пузырь на привязи: тянется за сердцем босса, чуть отставая. Босса больше нет — медленно падает в море и лопается
  const CAGE_R = 27;
  Shoal.step = (G, dt) => {
    const c = G.cage, bs = G.boss;
    if (!c) return;
    c.t += dt; c.ph += dt * (c.free ? 14 : 5);
    if (!c.free) {
      if (!bs) { G.cage = null; return; }
      const k = bs.core, side = k.x < 360 ? 1 : -1;
      // первая пленница: объясняем, что в пузыре, когда босс уже собрался, а его имя прочитано
      if (bs.born && c.t > 3.3 && !c.told) { c.told = true; if (Shoal.have.length === START) api.held(c.role); }
      c.a += ((bs.born ? 1 : 0) - c.a) * (1 - Math.exp(-dt * 2));
      c.side = lerp(c.side ?? side, side, 1 - Math.exp(-dt * 1.2));
      const gx = clamp(k.x + c.side * (k.rad + 88), L + 40, RX - 40), gy = clamp(k.y - 26 + 10 * Math.sin(c.t * 1.7), 110, 600);
      if (c.t < 0.1) { c.x = gx; c.y = gy; }
      c.vx += ((gx - c.x) * 9 - c.vx * 4) * dt; c.vy += ((gy - c.y) * 9 - c.vy * 4) * dt;
      c.x += c.vx * dt; c.y += c.vy * dt; c.kx = k.x; c.ky = k.y;
      if (bs.dying) { c.free = 1e-6; c.vy = -60; Shoal.add(c.role); api.rescued(c.role, c.x, c.y); }
      return;
    }
    c.free += dt; c.a = 1;
    const sea = G.surfAt(c.x);
    if (!c.out) {
      G.clearT = Math.max(G.clearT, 1.5); // уровень подождёт
      c.vx *= Math.exp(-dt * 2); c.vy += (Math.min(210, 60 + 260 * c.free) - c.vy) * (1 - Math.exp(-dt * 3));
      c.x = clamp(c.x + c.vx * dt + 26 * Math.sin(c.free * 3) * dt, L + 34, RX - 34); c.y += c.vy * dt;
      if (c.y + CAGE_R * 0.4 < sea && c.free < 6) return;
      c.out = 1e-6; c.vx = c.x < 360 ? 150 : -150; c.vy = -230;
      api.freed(c.role, c.x, c.y);
      return;
    }
    // выпрыгнула дугой, нырнула и уплыла
    c.out += dt;
    const wet = c.y > sea + 6;
    c.vy += (wet ? 60 - c.vy : 620) * dt * (wet ? 3 : 1); c.x += c.vx * dt; c.y += c.vy * dt;
    if (wet && !c.wet) { c.wet = true; AK.Water.splash(c.x, sea, 0.7, 14); }
    if (c.out > 2.4) G.cage = null;
  };
  // Рыбка в несколько штрихов: пленница и мальки. mini — край, бок, плавники
  Shoal.colors = role => ROLES[role].mini || [ROLES[role].coat[0], ROLES[role].coat[1], ROLES[role].coat[3]];
  Shoal.draw = (G, t) => {
    const c = G.cage;
    if (!c || c.a < 0.02) return;
    const { R } = AK, g = ROLES[c.role].glow, a = c.a * (c.out ? clamp(2.4 - c.out, 0, 1) : 1);
    R.lit(0);
    if (!c.free) { // нить к сердцу босса
      for (let i = 1; i < 9; i++) {
        const u = i / 9, x = lerp(c.kx, c.x, u), y = lerp(c.ky, c.y, u) + 16 * Math.sin(u * Math.PI);
        R.color(1, 0.35, 0.3, 0.5 * a * (0.6 + 0.4 * Math.sin(t * 6 - i)), 1); R.disc(x, y, 1.8);
      }
    }
    R.color(...g, 0.16 * a * (1 - 0.6 * R.solo), 1); R.soft(c.x, c.y, 70);
    // в пузыре рыбка время от времени разворачивается: f — косинус поворота, через анфас
    const sway = c.free ? 0 : 0.35 * Math.sin(t * 1.3), f = c.out ? 1 : Math.tanh(5 * Math.sin(t * 0.5));
    AK.Pals.mini({ x: c.x, y: c.y, a: c.out ? Math.atan2(c.vy, c.vx) : f * sway, f, ph: c.ph }, 1.9, Shoal.colors(c.role), a);
    if (!c.out) AK.Pals.bubble({ x: c.x, y: c.y, r: CAGE_R, t: 1, ph: c.ph * 0.1, pop: 0, wob: 0.25 }, t, a);
  };

  // ---------- Окраска ----------
  // Цвета рыбки с ролью поверх серебристых: PAL — палитра fish.js или fish-top.js. Во время приёма она ярче
  const TO = { back: [0, 1], flank: [1, 1], belly: [2, 1], edge: [0, 0.75], fin0: [3, 1], tail0: [3, 1], dors0: [3, 1], ray: [3, 0.5], dorsLine: [3, 0.45], gill: [0, 0.5], socket: [0, 0.4] };
  const PALE = { fin1: 3, tail1: 3, dors1: 3, edgeHi: 3, rim: 2, gillHi: 2, brow: 2 };
  Shoal.coat = (f, PAL) => {
    const c = ROLES[f.role]?.coat;
    if (!c) return;
    const m = 1 + 0.22 * f.gold;
    for (const k in TO) if (PAL[k]) { const v = c[TO[k][0]]; for (let i = 0; i < 3; i++) PAL[k][i] = Math.min(1, v[i] * TO[k][1] * m); }
    for (const k in PALE) if (PAL[k]) { const v = c[PALE[k]]; for (let i = 0; i < 3; i++) PAL[k][i] = lerp(v[i], 1, 0.45); }
    if (PAL.scMid) for (let i = 0; i < 3; i++) { PAL.scMid[i] = lerp(PAL.back[i], PAL.flank[i], 0.75); PAL.scSide[i] = lerp(PAL.flank[i], PAL.edge[i], 0.3); }
  };
})(window.AK);
