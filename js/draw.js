'use strict';
// Отрисовка сцены: сцена для глобального освещения (что светит и что заслоняет), сетка поля тяготения,
// тени, кирпичи с фаской и освещением, трещины, обломки, ракетка, мячи со следом и маркерами вращения,
// бонусы, лазеры, частицы, ударные волны, рамка поля, лампы с цветомузыкой, магнит ракетки, снаряды
// боссов (сами боссы — кирпичи, а их глаза, усы и перепонки рисует boss.js; рыбок — fish.js и fish-top.js, водоросли — seabed.js).
(function (AK) {
  const { R, U, P } = AK;
  const Wt = AK.Water;
  const { clamp } = U;
  const LX = -0.45, LY = -0.89; // направление на источник света (вверх-влево)
  const tmpO = new Float32Array(128), tmpI = new Float32Array(128), tmpS = new Float32Array(128);
  const cap = new Float32Array(52);

  const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  function capsule(x, y, hw, r, out) {
    let i = 0;
    const seg = 12;
    for (let s = 0; s <= seg; s++) { const a = -Math.PI / 2 + (s / seg) * Math.PI; out[i++] = x + hw + Math.cos(a) * r; out[i++] = y + Math.sin(a) * r; }
    for (let s = 0; s <= seg; s++) { const a = Math.PI / 2 + (s / seg) * Math.PI; out[i++] = x - hw + Math.cos(a) * r; out[i++] = y + Math.sin(a) * r; }
    return out;
  }
  function scaled(src, n, cx, cy, s, out) {
    for (let i = 0; i < n * 2; i += 2) { out[i] = cx + (src[i] - cx) * s; out[i + 1] = cy + (src[i + 1] - cy) * s; }
    return n * 2 === out.length ? out : out.subarray(0, n * 2);
  }
  function appear(g, k) {
    if (k.boss || k.esc) return k.show; // босс и его свита собираются сами (boss.js, escort.js)
    if (k.raft != null) return U.smooth(clamp(k.raft / 0.25, 0, 1)); // всплывает из воды (seas.js)
    if (g.focus) return 1; // прицел доступен с первого кадра — все препятствия сразу видны
    const t0 = ((k.y - 100) / 460) * 0.55 + Math.abs(k.x - 360) / 360 * 0.15;
    return U.smooth(clamp((g.levelTime - t0) / 0.35, 0, 1));
  }

  // ---------- Ленты ----------
  // Сетка, водоросли и рыбки — больше половины всех вершин кадра, а меняются от кадра к кадру чуть-чуть. Поэтому каждая
  // строится через кадр, а между ними повторяется готовая (R.play); рыбка при этом сдвигается вслед за собой. Чтобы
  // работа делилась между кадрами поровну, у каждой ленты своя очередь (slot). Кадры реже 30 в секунду — строим каждый
  // раз. key — от чего ещё зависит рисунок: сменилось — строим сразу.
  let frameNo = 0;
  function due(tp, t, slot, key) {
    const late = Math.abs(t - tp.t);
    if (tp.key === key && !(late > 0.03 || (late > 0.012 && (frameNo + slot) % 2 === 0))) return false;
    tp.t = t; tp.key = key;
    return true;
  }
  const gridTape = R.tape(), weedTape = R.tape(), frontTape = R.tape();

  // ---------- Поле тяготения ----------
  // Сетка прогибается к массам: узел смещён по направлению поля тем сильнее, чем поле больше
  // (с насыщением), а линии ярче там, где поле сильное, — так видны гравитационные колодцы.
  const GS = 32;
  // Поле в узлах — самое дорогое в кадре для процессора (узлов 700, кирпичей под сотню), а меняется оно медленно.
  // Поэтому за раз пересчитывается каждая GRID_EVERY-я строка: на глаз то же, а работы вчетверо меньше.
  const GRID_EVERY = 2; // сетка строится через кадр: вместе каждая строка — раз в четыре кадра
  let gx = null, gy = null, gi = null, gw = null, gdx = null, gdy = null, ga = null, gcols = 0, grows = 0;
  let gridFor = null, gridTurn = 0;
  const fv = [0, 0];
  function gravityGrid(g, t) {
    const k = g.gview * (R.gi ? 0.65 : 1); // на освещённом полу сетка скромнее
    if (k < 0.01) return;
    const cols = Math.ceil((g.R - g.L) / GS) + 1, rows = Math.ceil((g.H - g.T) / GS) + 1;
    if (cols !== gcols || rows !== grows) {
      gcols = cols; grows = rows;
      [gx, gy, gi, gw, gdx, gdy, ga] = Array.from({ length: 7 }, () => new Float32Array(cols * rows));
      gridFor = null;
    }
    // Новый уровень — всё поле сразу. У головоломок с фокусом движутся детали без гравитации, и поле меняется,
    // только когда разбит кирпич. Воду над сеткой всё равно проверяем каждый кадр.
    const fresh = gridFor !== g.lv || (g.focus && g.focus.gridDirty);
    gridFor = g.lv; gridTurn = (gridTurn + 1) % GRID_EVERY;
    if (g.focus) g.focus.gridDirty = false;
    for (let r = 0, i = 0; r < rows; r++) {
      const calc = fresh || (!g.focus && r % GRID_EVERY === gridTurn);
      for (let c = 0; c < cols; c++, i++) {
        const x = g.L + c * GS, y = g.T + r * GS;
        gw[i] = Wt.on ? clamp(1 - Wt.depth(x, y) / 40, 0.12, 1) : 1; // под водой сетка тонет
        if (calc) {
          g.field(x, y, fv);
          const a = Math.sqrt(fv[0] * fv[0] + fv[1] * fv[1]), d = 13 / (a + 500); // смещение 13·a/(a+500) px вдоль поля
          // и вся сеть колышется, как рыбацкая на волне
          gdx[i] = fv[0] * d + 3.2 * Math.sin(y * 0.021 + t * 0.55 + x * 0.006) + 1.5 * Math.sin(y * 0.047 - t * 0.8);
          gdy[i] = fv[1] * d + 3.2 * Math.sin(x * 0.019 - t * 0.5 + y * 0.007) + 1.5 * Math.sin(x * 0.043 + t * 0.7);
          ga[i] = Math.min(1, a / 1100);
        }
        gx[i] = x + gdx[i] * k; gy[i] = y + gdy[i] * k;
        gi[i] = k * ga[i];
      }
    }
    for (let i = 0; i < gi.length; i++) gi[i] = (0.018 * k + 0.128 * gi[i]) * gw[i];
    R.color(0.26, 0.72, 1, 1, 1);
    for (let r = 0; r < rows; r++) R.thread(gx, gy, gi, r * cols, 1, cols, 1);
    for (let c = 0; c < cols; c++) R.thread(gx, gy, gi, c, cols, rows, 1);
  }

  // ---------- Приманка ----------
  // Кирпичи, которые сейчас тянут мяч сильнее обычного, окружены кольцами, стягивающимися к ним, — как воронка.
  function lureRings(g, t) {
    const I = clamp(g.lureEach / 2e7, 0, 1);
    if (I < 0.02) return;
    for (const k of g.bricks) {
      if (!k.alive || g.isFixed(k)) continue;
      const c = k.color;
      for (let i = 0; i < 3; i++) {
        const f = (t * 0.8 + i / 3 + k.phase) % 1;           // 0 — кольцо далеко, 1 — у самого кирпича
        const r = k.rad * (1 + 2.6 * (1 - f) * (0.6 + 0.4 * I));
        R.color(c[0], c[1], c[2], 0.5 * I * f * (1 - f) * 4 * 0.5, 1);
        R.ring(k.x, k.y, r, 0.05 + 0.05 * f);
      }
      R.color(c[0], c[1], c[2], 0.2 * I, 1); R.soft(k.x, k.y, k.rad * 2.2);
    }
  }

  // ---------- Сцена для глобального освещения ----------
  // Рисуется до основной, в низком разрешении: rgb — излучение, альфа — заслонка. Всё рисуется непрозрачным:
  // луч останавливается на первой поверхности и забирает её свет, поэтому светить должен контур предмета.
  // На плоскости свет от точки спадает как 1/r, поэтому маленький мяч должен быть очень ярким.
  const E_BALL = 26, E_FIRE = 30, E_PADDLE = 1.6, E_CAP = 3, E_LASER = 6, E_SPARK = 3, E_EDGE = 0.6, E_HIT = 0.3;
  const E_SHOT = 4;  // снаряды босса
  const SELF = { normal: 0.25, strong: 0.14, explosive: 0, steel: 0, glass: 0, armor: 0.2, regen: 0.3, crystal: 0.7, phase: 0.2, // собственное свечение кирпичей
    door: 0.05, switch: 0, gate: 0.3, mirror: 0.12, key: 0.35, heart: 0.6, forge: 0.1, maker: 0.12, pusher: 0, ram: 0.05, cannon: 0.03, fan: 0.03, bumper: 0.1, gong: 0.03, grate: 0.02, chute: 0.03, tap: 0.1,
    basalt: 0.02, agate: 0.05, quartz: 0.35, statue: 0.6 };
  const AMB = R.amb.slice(); let gloom = 0;
  const SKY = [0.05, 0.055, 0.075];   // свет, приходящий из-за края экрана (снизу, из-под ракетки)
  const LIT_BRICK = 0.71;             // кирпич на 71% освещается и на 29% светится сам — всегда различим
  const BOUNCE = 0.55;                // блеск: какую долю упавшего света кирпич отдаёт стене вокруг
  // Без глобального освещения кирпич освещён ровным светом FLAT_LIGHT — столько в среднем достаётся ему от каскадов.
  // Без этого он весь светился бы сам: стена вдвое ярче, чем со светом, и треть её выгорает до белого.
  const FLAT_LIGHT = 0.5, FLAT = 1 - LIT_BRICK + LIT_BRICK * FLAT_LIGHT;

  // Свет, который считается в два кадра (renderer.js), отстаёт от рисунка: у бегущего мяча тень на полу оставалась бы
  // позади. Поэтому мяч и ракетка стоят в сцене света там, где окажутся к этому времени; lead — через сколько секунд.
  // У препятствий мяч не опережаем: он мог бы попасть внутрь кирпича.
  let lead = 0, prevT = 0, padX = 360;
  const at = [0, 0];
  function ahead(g, b) {
    at[0] = b.x; at[1] = b.y;
    if (!lead) return at;
    const p = g.paddle, x = b.x + b.vx * lead, y = b.y + b.vy * lead;
    if (b.stuck) { at[0] += padX - p.x; return at; }
    if (x < g.L + b.r || x > g.R - b.r || y < g.T + b.r) return at;
    if (Math.abs(y - p.y) < p.r + b.r && Math.abs(x - padX) < p.hw + p.r + b.r) return at;
    for (const k of g.bricks) if (k.alive && (k.x - x) ** 2 + (k.y - y) ** 2 < (k.rad + b.r) ** 2) return at;
    at[0] = x; at[1] = y;
    return at;
  }
  // Мяч как лампа над кирпичами: в темноте (lamps.js) свет из-за спины первого ряда до второго не доходит, и стена была бы
  // видна одной строкой
  function torch(g, b, dark) {
    const s = b.lamp || (b.lamp = { r: 7, ang: 0, half: Math.PI, soft: 1, col: [0, 0, 0], over: true }), fire = g.ablaze(b), e = 15 * dark * (1 - 0.85 * (b.grip?.dim || 0)); // утонул в плоти (flesh.js) — светит изнутри, а не слепит
    s.x = b.x; s.y = b.y; s.col[0] = (fire ? 1.3 : 0.8) * e; s.col[1] = (fire ? 0.68 : 0.94) * e; s.col[2] = (fire ? 0.26 : 1.05) * e;
    return s;
  }
  function giScene(g, t, spots) {
    const { H, L, R: RX, T } = g;
    const c2 = g.lv.c2;
    // неоновая кромка поля — мягкий цветной свет по краям
    const e = E_EDGE * (0.65 + 0.25 * Math.sin(t * 2)) * (1 - 0.7 * gloom);
    R.color(c2[0] * e, c2[1] * e, c2[2] * e, 1);
    R.rect(L - 4, T, 4, H - T); R.rect(RX, T, 4, H - T); R.rect(L - 4, T - 4, RX - L + 8, 4);
    // лампы (lamps.js) светят в свой конус (см. gi.js); в список источников — раньше мячей, чтобы при
    // мультиболе в растр уходили лишние мячи, а не лампы
    for (const s of spots) if (!s.over && !s.tilt) { const k = s.gi || 1; R.giSpot(s.x, s.y, s.r, s.col[0] * k, s.col[1] * k, s.col[2] * k, s.ang, s.half, s.soft); }
    if (g.geode) AK.GeodeDraw.gi(g, t); // статуя: куски лягут поверх и заслонят её
    // кирпичи заслоняют свет и слабо светятся своим цветом; взрывные тлеют оранжевым; удар вспыхивает.
    // Стекло свет пропускает, растаявший призрак — тоже.
    for (const k of g.bricks) {
      if (!k.alive || k.kind === 'glass' || k.kind === 'gate' || k.ghost) continue;
      const s = appear(g, k);
      if (s <= 0) continue;
      const wo = s !== 1 ? scaled(k.world, k.n, k.x, k.y, s, tmpO) : k.world;
      const [r, gg, b] = k.kind === 'crystal' ? gemColor(k, t) : k.color, f = k.kind === 'bumper' ? 0 : k.flash * E_HIT * (1 - 0.6 * R.solo); // бампер вспыхивает своим цветом (gear-draw.js)
      if (g.geode) R.color(...AK.GeodeDraw.glow(g, k, t), 1);
      else if (k.kind === 'explosive') {
        const q = AK.Charge.light(k, t, 0) * s;
        R.color(q + f, q * 0.42 + f, q * 0.1 + f, 1);
      } else if (k.food) {
        // золото в камне светит тёплым, чуть дышит
        const q = (0.5 + 0.12 * Math.sin(t * 2.2 + k.phase)) * s;
        R.color(GOLD[0] * q + f, GOLD[1] * q + f, GOLD[2] * q + f, 1);
      } else {
        const se = SELF[k.kind] * s * (k.kind === 'crystal' ? 1 : 1 - 0.95 * R.dark) + 0.5 * (k.glow || 0) * R.dark;
        R.color(r * se + f, gg * se + f, b * se + f, 1);
      }
      R.poly(wo);
      if (R.gloss) { R.lit(1); R.color(r * BOUNCE, gg * BOUNCE, b * BOUNCE, 1, 1); R.poly(wo); R.lit(0); } // чем осветило, тем и светит дальше: стена рядом берёт его цвет
    }
    for (const e of g.explQ) if (e.k) { const q = AK.Charge.light(e.k, t + g.lag, armOf(e)); R.color(q, q * 0.45, q * 0.13, 1); R.poly(e.k.world); } // запущенные
    AK.Gear.gi(g, t); AK.Ufo.gi(t); AK.Events.gi(g, t); AK.Escort.gi(g, t); AK.PumpDraw.gi(g, t);
    if (g.tower) AK.Tower.gi(g, t);
    if (g.cav) AK.Cavalry.gi(g, t);
    if (g.geode) AK.GeodeDraw.gi2(g, t);
    if (g.disco) AK.DiscoDraw.gi(g);
    if (g.mine) AK.FleetDraw.gi(g, t);
    if (g.puzzle) AK.Puzzle.gi(g, t); // порталы, сердца, горящие лампы переключателей
    // осколки светят, как кирпич, от которого откололись
    for (const d of g.debris) {
      const [r, gg, b] = tint(d.k, t), e = SELF[d.kind];
      R.color(r * e, gg * e, b * e, 1);
      R.fan(P.transform(d.local, d.x, d.y, d.a, d.world), d.x, d.y);
    }
    for (const u of g.powerups) {
      const c = g.PU_COLORS[u.type];
      R.color(c[0] * 1.6, c[1] * 1.6, c[2] * 1.6, 1);
      const q = g.size.item;
      R.poly(capsule(u.x, u.y + Math.sin(u.t * 6) * 1.5, 9 * q, 9.5 * q, cap));
    }
    for (const f of g.fishes) R.zoom(f.x, f.y, AK.Pals.grow(g), () => f.gi());
    // ракетка светится голубым (под магнитом — ярче), торцы — оранжевым
    const p = g.paddle, pe = E_PADDLE * (1 + p.flash * 1.5 + g.magnet * 1.5) * (p.stone > 0 ? 0.1 : 1); // камень не светится
    R.color(0.1 * pe, 0.78 * pe, pe, 1);
    R.poly(capsule(padX, p.y, p.hw, p.r, cap));
    const ce = E_CAP * (0.45 + 0.15 * Math.sin(t * 5) + p.flash * 0.5) * (p.stone > 0 ? 0.1 : 1);
    R.color(ce, ce * 0.32, ce * 0.06, 1);
    if (!g.cav) { R.disc(padX - p.hw, p.y, p.r); R.disc(padX + p.hw, p.y, p.r); } // у катера кавалерии сопел нет
    for (const z of g.lasers) { R.color(E_LASER, E_LASER * 0.4, E_LASER * 0.4, 1); R.line(z.x, z.y, z.x, z.y + 18, 4); }
    if (g.boss) g.boss.gi(t);
    for (const s of g.shots) { const c = s.col, e = E_SHOT; R.color(c[0] * e, c[1] * e, c[2] * e, 1); R.disc(s.x, s.y, s.r * 0.8); }
    // искры светят; пламя и дымки — нет: они непрозрачны для лучей, и огненный мяч, окутанный ими,
    // мерцал бы, загораживая сам себя
    for (const q of g.particles) {
      if (q.type !== 0) continue;
      const a = q.life / q.max, c = q.col, k = E_SPARK * a;
      R.color(c[0] * k, c[1] * k, c[2] * k, 1);
      R.disc(q.x, q.y, 2);
    }
    AK.Blast.gi(g);
    for (const w of g.waves) {
      const kf = (w.f || 0) / w.max; // вспышка в середине
      if (kf < 0.3) { const f = (0.3 - kf) * 40; R.color(f, f * 0.85, f * 0.6, 1); R.disc(w.x, w.y, Math.min(58, w.r * 0.22)); } // не шире огня: внутри источника света темно
    }
    // мячи — главный источник; считаются аналитически, в растр — только если их слишком много.
    // Яркость задаётся в настройках; без света мяч остаётся непрозрачным диском и отбрасывает мягкую тень.
    const kl = AK.S.ballLight + 0.42 * R.dark * (1 - 0.65 * R.solo); // в темноте он светит, что бы ни стояло в настройках
    for (const b of g.balls) {
      if (b.grip?.hide) continue; // в стволе пушки
      const fire = g.ablaze(b), ke = kl * (1 - 0.72 * (b.grip?.dim || 0));
      const er = (fire ? E_FIRE : E_BALL * 0.85) * ke, eg = (fire ? E_FIRE * 0.55 : E_BALL * 0.92) * ke, eb = (fire ? E_FIRE * 0.22 : E_BALL) * ke;
      const [x, y] = ahead(g, b);
      if (R.giLight(x, y, b.r, er, eg, eb, true)) continue;
      R.color(er, eg, eb, 1);
      R.disc(x, y, b.r);
    }
  }

  // ---------- Тени ----------
  function shadows(g) {
    for (const k of g.bricks) {
      if (!k.alive || k.printing != null) continue;
      const s = appear(g, k);
      if (s <= 0) continue;
      R.color(0, 0, 0, k.kind === 'glass' ? 0.14 : k.kind === 'phase' ? 0.38 * k.vis : 0.38);
      const n = k.n, w = k.world;
      for (let i = 0; i < n * 2; i += 2) { tmpS[i] = k.x + (w[i] - k.x) * s + 7; tmpS[i + 1] = k.y + (w[i + 1] - k.y) * s + 9; }
      R.poly(tmpS.subarray(0, n * 2));
    }
    for (const d of g.debris) {
      if (d.inW) continue;
      R.color(0, 0, 0, 0.34);
      R.fan(P.transform(d.local, d.x + 7, d.y + 9, d.a, d.world), d.x + 7, d.y + 9);
    }
    const p = g.paddle;
    R.color(0, 0, 0, 0.38);
    if (!hullInWater(g)) R.poly(capsule(p.x + 7, p.y + 9, p.hw, p.r, cap)); // на воде тень рисует FS_BG
    R.color(0, 0, 0, 0.35);
    for (const b of g.balls) R.soft(b.x + 6, b.y + 8, b.r * 1.7);
    for (const u of g.powerups) R.soft(u.x + 6, u.y + 8, 20 * g.size.item);
  }

  // ---------- Кирпичи ----------
  const TOUGH = { strong: 1, regen: 1, armor: 1 };
  // Кристалл переливается всеми цветами
  const gemColor = (k, t) => U.hsl(t * 0.18 + k.phase / 6.283, 0.85, 0.64);
  // Сердцебиение живого кирпича: два толчка и пауза
  const beat = x => { const f = x % 1; return Math.exp(-((f - 0.1) ** 2) * 600) + 0.6 * Math.exp(-((f - 0.3) ** 2) * 600); };
  // Радиус вписанной окружности формы (для бликов внутри кирпича)
  function inradius(k) {
    if (k.inr) return k.inr;
    if (k.circle) return (k.inr = k.circle);
    const v = k.local, n = v.length / 2;
    let m = Infinity;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ex = v[j * 2] - v[i * 2], ey = v[j * 2 + 1] - v[i * 2 + 1];
      m = Math.min(m, Math.abs(v[i * 2] * ey - v[i * 2 + 1] * ex) / (Math.hypot(ex, ey) || 1));
    }
    return (k.inr = m);
  }
  // Цвет кирпича и его осколков
  const tinted = [0, 0, 0];
  function tint(k, t) {
    let [r, gg, b] = k.kind === 'crystal' ? gemColor(k, t) : k.kind === 'explosive' ? AK.Charge.CASE : k.color;
    // Синие камни на фоне моря должны читаться и в тени прожекторов.
    if (b > r && b > gg) gg += 0.19 * (b - Math.max(r, gg));
    const f = k.maxHp > 1 && k.kind !== 'crystal' ? 0.72 + 0.28 * (Math.max(0, k.hp) / k.maxHp) : 1; // битый темнее; сталь не меняется никогда
    let far = k.deep ? 1 + 0.42 * clamp(k.deep / 100, -1, 0.2) : 1; // босс в развороте: дальний бок темнее
    if (k.boss && AK.G.boss?.lurk > 0) far *= 1 - 0.55 * AK.G.boss.lurk; // спрятался в темноте: виден силуэт
    if (k.boss && R.solo > 0) far *= 1 + 1.3 * R.solo * clamp(1 - Math.max(r, gg, b) / 0.62, 0, 1); // под одними прожекторами тёмный камень сливался бы с залом
    tinted[0] = r * f * far; tinted[1] = gg * f * far; tinted[2] = b * f * far;
    const c = k.boss && AK.G.boss && AK.G.boss.tone; // заиндевел или окаменел (escort.js)
    if (c && c.f > 0) { const v = (0.35 + 0.8 * Math.max(r, gg, b)) * c.f; for (let i = 0; i < 3; i++) tinted[i] = tinted[i] * (1 - c.f) + c.col[i] * v; }
    return tinted;
  }
  // Материал (FS_MAIN material): камень со сколами, сталь — шлифованный металл; стекло, призрак, кристалл
  // и босс — без него
  const isMetal = k => k.kind === 'steel' || k.kind === 'explosive' || k.kind === 'door' || k.kind === 'switch';
  const matOf = k => (k.boss ? (k.mat === 'stone' || (AK.G.boss?.tone?.mat && AK.G.boss.tone.f > 0.4) ? R.MAT_STONE : k.mat === 'metal' ? R.MAT_METAL : 0) : k.kind === 'glass' || k.kind === 'gate' || k.kind === 'phase' || k.kind === 'crystal' ? 0 : isMetal(k) ? R.MAT_METAL : R.MAT_STONE);
  // Броня: толстые стальные накладки поверх рёбер, с тёмной оправой, бликом и заклёпками — видно издалека, с какой
  // стороны кирпич закрыт. На стыке двух закрытых рёбер накладки сходятся в угол
  const PLATE_OUT = 2.5, PLATE_IN = 7.5, PQ = new Float32Array(8), PM = [0, 0];
  // Угол накладки у вершины между рёбрами с нормалями (ax, ay) и (bx, by): куда и во сколько раз дальше отступать
  function miter(ax, ay, bx, by) {
    const q = 1 / Math.max(0.5, 1 + ax * bx + ay * by);
    PM[0] = (ax + bx) * q; PM[1] = (ay + by) * q;
  }
  function plates(k, wo, s, t, gi) {
    const n = k.n, on = k.armor, deep = Math.min(PLATE_IN, inradius(k) * 0.55) * s;
    const normal = i => {
      const j = (i + 1) % n, ex = wo[j * 2] - wo[i * 2], ey = wo[j * 2 + 1] - wo[i * 2 + 1], l = Math.hypot(ex, ey) || 1;
      return [(k.orient * ey) / l, (-k.orient * ex) / l, l];
    };
    // углы накладки: out — наружу, inn — внутрь от ребра
    const corners = (i, N, out, inn) => {
      const p = (i + n - 1) % n, j = (i + 1) % n;
      for (const [v, at, o] of [[i, on[p] ? normal(p) : N, 0], [j, on[j] ? normal(j) : N, 1]]) {
        miter(N[0], N[1], at[0], at[1]);
        const x = wo[v * 2], y = wo[v * 2 + 1];
        PQ[o ? 2 : 0] = x + PM[0] * out; PQ[o ? 3 : 1] = y + PM[1] * out;
        PQ[o ? 4 : 6] = x - PM[0] * inn; PQ[o ? 5 : 7] = y - PM[1] * inn;
      }
    };
    const quad = f => R[f](PQ[0], PQ[1], PQ[2], PQ[3], PQ[4], PQ[5], PQ[6], PQ[7]);
    const f = gi ? 1 : FLAT + 0.15;
    for (let i = 0; i < n; i++) if (on[i]) { corners(i, normal(i), PLATE_OUT + 1.3, deep + 1.3); R.color(0.02, 0.03, 0.06, 0.9); quad('quad'); }
    let run = 0;
    for (let i = 0; i < n; i++) {
      if (!on[i]) { run = 0; continue; }
      const N = normal(i), d = N[0] * LX + N[1] * LY, h = (0.82 + 0.22 * d + 0.06 * Math.sin(t * 1.7 + k.phase)) * f;
      corners(i, N, PLATE_OUT, deep);
      R.color(0.86 * h, 0.91 * h, h, 1); R.color2(0.42 * h, 0.47 * h, 0.56 * h, 1); quad('quadG');
      R.color(1, 1, 1, 0.55 + 0.25 * d); R.line(PQ[0], PQ[1], PQ[2], PQ[3], 1.1);
      // заклёпки — по длинному ребру две, по дуге — через шаг
      run += N[2];
      const at = N[2] >= 30 ? [0.2, 0.8] : run >= 13 ? [0.5] : [];
      if (at.length) run = 0;
      for (const u of at) {
        const x = U.lerp(U.lerp(PQ[0], PQ[2], u), U.lerp(PQ[6], PQ[4], u), 0.52), y = U.lerp(U.lerp(PQ[1], PQ[3], u), U.lerp(PQ[7], PQ[5], u), 0.52);
        R.color(0.08, 0.1, 0.16, 0.85); R.disc(x + 0.4, y + 0.6, 2.3 * s);
        R.color(0.95 * f, 0.97 * f, f, 1); R.disc(x, y, 1.6 * s);
      }
    }
  }
  const RIM = [0.76, 0.44];
  function rims(k, wi, s, r, gg, b) {
    const n = k.n;
    for (let m = Math.min(k.hp - 1 - k.plus, RIM.length) - 1; m >= 0; m--) {
      const f = RIM[m], X = i => U.lerp(k.x, wi[i * 2], f), Y = i => U.lerp(k.y, wi[i * 2 + 1], f);
      if (k.circle) { // круглый — одним кольцом
        const q = Math.hypot(wi[0] - k.x, wi[1] - k.y) * f;
        R.color(0.02, 0.02, 0.05, 0.8); R.ring(k.x, k.y, q + 1.8 * s, 3.6 * s / (q + 1.8 * s));
        R.color(0.45 + 0.55 * r, 0.45 + 0.55 * gg, 0.45 + 0.55 * b, 1); R.ring(k.x - 0.3, k.y - 0.5, q + 0.9 * s, 1.8 * s / (q + 0.9 * s));
        continue;
      }
      for (let i = 0, j = n - 1; i < n; j = i++) { R.color(0.02, 0.02, 0.05, 0.8); R.line(X(j), Y(j), X(i), Y(i), 3.6 * s); }
      R.color(0.45 + 0.55 * r, 0.45 + 0.55 * gg, 0.45 + 0.55 * b, 1);
      for (let i = 0, j = n - 1; i < n; j = i++) R.line(X(j) - 0.3, Y(j) - 0.5, X(i) - 0.3, Y(i) - 0.5, 1.7 * s);
    }
  }
  // Кирпичи — в том порядке, в каком их рисовать: пока босс разворачивается (boss.js rig), ближние к нам — поверх дальних
  const layers = list => (list.some(k => k.deep && k.alive) ? list.slice().sort((a, b) => (a.deep || 0) - (b.deep || 0)) : list);
  function brick(g, k, t) {
    const s = appear(g, k);
    if (!k.flesh && k.pod?.rope !== 'gut') R.meat(false);
    if (s <= 0 || (k.gear && AK.Gear.brick(k, t, s)) || ((k.beam || k.gun) && AK.FleetDraw.brick(g, k, t, s))) return;
    if (k.flesh && AK.FleetDraw.brick(g, k, t, s)) { if (k.food || k.took) { R.meat(false); nuggets(k, s, t, R.gi); } return; } // машину рисует gear-draw.js, подвес и пушку корабля — fleet-draw.js
    const n = k.n;
    const wo = s !== 1 ? scaled(k.world, n, k.x, k.y, s, tmpO) : k.world;
    const wi = s !== 1 ? scaled(k.worldIn, n, k.x, k.y, s, tmpI) : k.worldIn;
    let [r, gg, b] = tint(k, t);
    const steel = k.kind === 'steel', hardy = steel || TOUGH[k.kind] || k.kind === 'door' || k.kind === 'switch';
    const field = k.kind === 'gate';
    const glass = k.kind === 'glass', phase = k.kind === 'phase';
    const shimmer = steel ? 0.12 * Math.sin(t * 1.7 + k.x * 0.025 - k.y * 0.01) : 0;
    // стекло полупрозрачное, призрак тает почти до нуля
    // ворота — светящееся поле; открытая дверь почти исчезает
    const fade = glass ? 0.6 : phase ? 0.1 + 0.9 * k.vis : field ? 0.42 : k.kind === 'door' ? 0.12 + 0.88 * k.vis : k.boss && k.alpha !== undefined ? k.alpha : 1;
    R.fade(fade);

    const gi = R.gi, lit = LIT_BRICK;
    if (!gi) { r *= FLAT; gg *= FLAT; b *= FLAT; }
    // узор материала у каждого кирпича свой (сдвиг по его фазе)
    const mat = matOf(k);
    const ou = k.phase * 83, ov = k.phase * 137, bw = k.bevel || 4.5;
    const edg = mat ? k.edges || (k.edges = R.edges(k.local, k.inset, k.orient)) : null;

    // мягкое свечение вокруг (при глобальном освещении его даёт собственный свет кирпича)
    if (!gi) { R.color(r, gg, b, steel ? 0.028 : 0.076, 1); R.soft(k.x, k.y, k.rad * 1.45 * s); }

    // расколотый — из кусков, которые уже разошлись (hurt-draw.js)
    const broken = AK.Shards.broken(k);
    if (broken) { AK.HurtDraw.pieces(k, s, t, shard, k.color); R.fade(fade); }
    // фаска: каждое ребро освещено по своей нормали; бронированные рёбра — стальные
    if (!broken) for (let i = 0; i < n; i++) {
      const j = i + 1 < n ? i + 1 : 0;
      const ax = wo[i * 2], ay = wo[i * 2 + 1], bx = wo[j * 2], by = wo[j * 2 + 1];
      const ex = bx - ax, ey = by - ay, l = Math.hypot(ex, ey) || 1;
      const nx = (k.orient * ey) / l, ny = (-k.orient * ex) / l;
      const plate = k.armor && k.armor[i];
      const er = plate ? 0.6 : r, eg = plate ? 0.64 : gg, eb = plate ? 0.72 : b;
      const d = nx * LX + ny * LY;
      if (mat) {
        // край с материалом: светотень подушки считает шейдер, здесь — цвет грани у края
        const f = gi ? 0.8 : steel ? 0.85 + shimmer : 0.9;
        if (gi) R.lit(lit, nx * 2, ny * 2, 1);
        R.color(er * f, eg * f, eb * f, 1);
      } else if (gi) {
        // Та же светотень, что без освещения, только мягче, — кирпич остаётся объёмным даже в ровном свете.
        // Свет берём снаружи ребра, и шейдер добавит своё: фаска, обращённая к настоящему источнику, светлее.
        const sh = 0.72 + 0.4 * d + shimmer;
        const hi = hardy || plate ? 0.14 * Math.max(0, d) ** 2 : 0.05 * Math.max(0, d);
        R.lit(lit, nx * 4, ny * 4, 1);
        R.color(er * sh + hi, eg * sh + hi, eb * sh + hi, 1);
      } else {
        const sh = 0.6 + 0.55 * d + shimmer;
        const hi = hardy || plate ? 0.22 * Math.max(0, d) ** 2 : 0.08 * Math.max(0, d);
        R.color(er * sh + hi, eg * sh + hi, eb * sh + hi, 1);
      }
      if (mat) R.bevelM(wo, wi, k.local, k.inset, i, j, ou, ov, plate ? R.MAT_METAL : mat, edg);
      else R.quad(ax, ay, bx, by, wi[j * 2], wi[j * 2 + 1], wi[i * 2], wi[i * 2 + 1]);
    }
    // грань (у стекла — ещё прозрачнее фаски)
    if (glass) R.fade(0.32);
    if (broken) R.lit(gi ? lit : 0, 0, 0, 1); else if (gi) {
      R.lit(lit, 0, 0, 1);
      R.color(r * 0.8, gg * 0.8, b * 0.8, 1);
      R.color2(r * 0.95, gg * 0.95, b * 0.95, 1);
      if (mat || R.gloss) R.faceM(wi, k.inset, k.x, k.y, LX, LY, 0.15, ou, ov, mat || R.MAT_GLASS, bw);
      else R.polyShade(wi, k.x, k.y, LX, LY, 0.15);
    } else {
      const f = steel ? 0.85 + shimmer : 0.9;
      R.color(r * f, gg * f, b * f, 1);
      R.color2(Math.min(1, r * 1.1 + 0.03), Math.min(1, gg * 1.1 + 0.03), Math.min(1, b * 1.1 + 0.03), 1);
      if (mat) R.faceM(wi, k.inset, k.x, k.y, LX, LY, 0.2, ou, ov, mat, bw);
      else R.polyShade(wi, k.x, k.y, LX, LY, 0.2);
    }
    R.fade(fade);

    // прочность видна сразу: сколько ударов кирпич ещё выдержит сверх последнего, столько на нём врезанных ободков;
    // каждый удар гасит один
    if (k.hp - k.plus > 1 && TOUGH[k.kind] && !k.boss) rims(k, wi, s, r, gg, b);
    // заклёпки у стальных
    else if (steel && !k.boss) AK.HurtDraw.steel(k, wi, s, t, gi ? 0.86 : FLAT);
    else if (hardy && n <= 8 && (!TOUGH[k.kind] || k.boss)) {
      for (let i = 0; i < n; i++) {
        const x = U.lerp(k.x, wi[i * 2], 0.7), y = U.lerp(k.y, wi[i * 2 + 1], 0.7);
        R.color(0.05, 0.05, 0.08, 0.5); R.disc(x + 0.6, y + 0.8, 1.9 * s);
        R.color(0.9, 0.92, 1, 0.75); R.disc(x, y, 1.5 * s);
      }
    }
    if (k.armor) plates(k, wo, s, t, gi);
    if (k.kind === 'explosive') AK.Charge.draw(R, k, s, t, k.arm || 0, gi ? LIT_BRICK : 0);
    // стекло: блик-отражение — две косые черты, не поворачиваются вместе с кирпичом
    if (glass) {
      const q = inradius(k) * s;
      R.lit(0);
      R.color(1, 1, 1, 0.5, 1);
      R.line(k.x - q * 0.75, k.y + q * 0.1, k.x - q * 0.1, k.y - q * 0.75, 1.6);
      R.color(1, 1, 1, 0.3, 1);
      R.line(k.x - q * 0.25, k.y + q * 0.45, k.x + q * 0.35, k.y - q * 0.15, 1.2);
      // по стеклу иногда пробегает искра
      const u = (t * 0.4 + k.phase) % 3;
      if (u < 1) { R.color(1, 1, 1, Math.sin(u * Math.PI) * 0.6, 1); R.soft(k.x + (u - 0.5) * q * 1.4, k.y - (u - 0.5) * q * 1.4, q * 0.7); }
      R.lit(gi ? LIT_BRICK : 0, 0, 0, 1);
    }
    // живой: внутри бьётся зелёное сердце, по граням — жилки; раненый бьётся чаще, а с каждым заживлением
    // сердце тускнеет — когда силы (k.sap) кончились, оно замирает
    if (k.kind === 'regen') {
      const v = 0.3 + 0.35 * k.sap, p = k.sap > 0 ? beat(t * (k.hp < k.maxHp ? 1.6 : 0.9) + k.phase) : 0;
      R.lit(0);
      R.color(0.4, 1, 0.55, (0.22 + 0.32 * p) * v, 1);
      for (let i = 0; i < n; i++) R.line(k.x, k.y, U.lerp(k.x, wi[i * 2], 0.8), U.lerp(k.y, wi[i * 2 + 1], 0.8), 1.1);
      R.color(0.4, 1, 0.5, (0.25 + 0.45 * p) * v * (gi ? 0.6 : 1), 1); R.soft(k.x, k.y, inradius(k) * (1.3 + 0.3 * p) * s);
      R.color(0.85, 1, 0.85, (0.5 + 0.5 * p) * v, 1); R.disc(k.x, k.y, (2 + 1.2 * p) * s);
      R.lit(gi ? LIT_BRICK : 0, 0, 0, 1);
    }
    // кристалл: грани от центра к углам и звёздочка, перебегающая по углам
    if (k.kind === 'crystal') {
      R.lit(0);
      R.color(1, 1, 1, 0.22, 1);
      for (let i = 0; i < n; i++) R.line(k.x, k.y, wi[i * 2], wi[i * 2 + 1], 1);
      const f = t * 1.3 + k.phase, i = Math.floor(f) % n, a = Math.sin((f % 1) * Math.PI);
      const x = wi[i * 2], y = wi[i * 2 + 1], z = (3 + 5 * a) * s;
      R.color(1, 1, 1, 0.9 * a, 1); R.line(x - z, y, x + z, y, 1.2); R.line(x, y - z, x, y + z, 1.2);
      R.color(1, 1, 1, 0.5 * a, 1); R.soft(x, y, z * 1.2);
      R.lit(gi ? LIT_BRICK : 0, 0, 0, 1);
    }
    // золотой (game.js): в кирпич вросли самородки
    if (k.food || k.took) nuggets(k, s, t, gi);
    // трещины
    if (k.cracks.length && !k.arm) { if (!broken) AK.HurtDraw.fissures(k, s); } else if (k.cracks.length) {
      const c = Math.cos(k.ang), sn = Math.sin(k.ang);
      for (const pts of k.cracks) {
        for (let i = 0; i + 3 < pts.length; i += 2) {
          const x0 = k.x + (pts[i] * c - pts[i + 1] * sn) * s, y0 = k.y + (pts[i] * sn + pts[i + 1] * c) * s;
          const x1 = k.x + (pts[i + 2] * c - pts[i + 3] * sn) * s, y1 = k.y + (pts[i + 2] * sn + pts[i + 3] * c) * s;
          R.lit(0); // запущенный заряд: из трещин бьёт свет
          R.color(1, 0.35 + 0.45 * k.arm, 0.08 + 0.4 * k.arm * k.arm, 0.25 + 0.55 * k.arm, 1); R.line(x0, y0, x1, y1, 0.9 + 1.1 * k.arm);
        }
      }
    }
    R.lit(0);
    R.fade(1);
    if (k.pz && g.puzzle) AK.Puzzle.deco(g, k, s, t, gi); // значки механизмов (puzzle.js)
    // призрак, пока его нет, выдаёт мерцающий контур — видно, где он появится
    if (phase && k.vis < 1) {
      const a = (1 - k.vis) * (0.25 + 0.15 * Math.sin(t * 9 + k.phase));
      R.color(0.85, 0.8, 1, a, 1);
      for (let i = 0; i < n; i++) {
        const j = i + 1 < n ? i + 1 : 0;
        const ax = wo[i * 2], ay = wo[i * 2 + 1], bx = wo[j * 2], by = wo[j * 2 + 1];
        R.line(U.lerp(ax, bx, 0.2), U.lerp(ay, by, 0.2), U.lerp(ax, bx, 0.8), U.lerp(ay, by, 0.8), 1.4);
      }
    }
    // удар: кирпич вспыхивает своим цветом, а не белым, — рядом мяч, и он белый
    if (k.flash > 0) { const c = k.color, f = k.flash; R.color(0.3 + 0.7 * c[0], 0.3 + 0.7 * c[1], 0.3 + 0.7 * c[2], f * 0.24 * fade * (1 - 0.5 * R.solo), 1); R.poly(wo); }
  }

  // Запущенный заряд (game.js arm) дрожит и раздувается, вокруг сжимается кольцо. Дрожь — по часам экрана: в замедлении
  // она бы только покачивалась.
  const armOf = e => clamp(1 - e.t / e.T, 0, 1);
  function armed(g, e, t) {
    const k = e.k, a = k.arm = Math.max(0.01, armOf(e)), now = t + g.lag, q = 1.5 * a, z = 1 + 0.13 * a * a * a + 0.03 * a * Math.sin(now * 50);
    const dx = q * Math.sin(now * 83), dy = q * Math.sin(now * 97 + 1);
    const o = e.view || (e.view = Object.assign(Object.create(k), { world: new Float32Array(k.world.length), worldIn: new Float32Array(k.worldIn.length) }));
    for (const f of ['world', 'worldIn']) for (let i = 0; i < k.n * 2; i += 2) {
      o[f][i] = k.x + dx + (k[f][i] - k.x) * z; o[f][i + 1] = k.y + dy + (k[f][i + 1] - k.y) * z;
    }
    o.x = k.x + dx; o.y = k.y + dy; o.flash = Math.max(0, 0.45 - a * 5);
    brick(g, o, now);
    AK.Charge.ring(R, e, a, g.BLAST_R);
  }

  // Разозлившийся босс светится изнутри красным
  function furyGlow(bs, t) {
    const a = bs.fury * (0.8 + 0.2 * Math.sin(t * 7)) * (1 - 0.75 * R.solo); // в темноте красный ореол казался бы сплошным свечением
    R.lit(0);
    // не прибавлением света: у корабля, повернувшегося носом, все кирпичи в одной точке — вышло бы белое пятно
    for (const k of bs.parts) if (k.alive && k.show > 0.9) { R.color(1, 0.1, 0.02, 0.3 * a); R.soft(k.x, k.y, k.rad * 2.6); }
    R.color(1, 0.3, 0.08, 0.3 * a, 1); R.soft(bs.core.x, bs.core.y, 110);
  }

  // ---------- Оснастка подвижных кирпичей ----------
  // Нити маятников с точками подвеса, рельсы конвейеров и оси роторов и колец — то, на чём держатся кирпичи.
  // Рисуется под кирпичами; оси, рельсы и подвесы остаются и тогда, когда всё, что на них было, разбито.
  // В шахте (mine.js) кирпичи докладываются в тот же список, а их оснастка стоит в координатах шахты —
  // на экране она ниже на g.mine.scroll.
  let rigFor = null, rigN = 0, rig = null;
  function buildRig(bricks) {
    const pend = new Map(), tracks = new Map(), axles = new Map();
    for (const k of bricks) {
      const m = k.motion;
      if (!m) continue;
      if (m.type === 'swing') {
        const key = m.px.toFixed(1) + ',' + m.py.toFixed(1);
        if (!pend.has(key)) pend.set(key, { x: m.px, y: m.py, bricks: [] });
        pend.get(key).bricks.push(k);
      } else if (m.type === 'track') {
        const key = [m.cx, m.cy, m.hl, m.r, m.rot].map(v => (v || 0).toFixed(1)).join();
        if (tracks.has(key)) continue;
        const pts = [], per = P.trackLen(m), o = {};
        for (let i = 0; i <= 96; i++) { P.trackAt(m, (i / 96) * per, o); pts.push(o.x, o.y); }
        tracks.set(key, pts);
      } else if (m.type === 'orbit') {
        axles.set(m.cx.toFixed(1) + ',' + m.cy.toFixed(1), [m.cx, m.cy]);
      }
    }
    return { pend: [...pend.values()], tracks: [...tracks.values()], axles: [...axles.values()] };
  }
  function bolt(x, y, r) {
    R.color(0.05, 0.06, 0.09, 0.6); R.disc(x + 1, y + 1.4, r * 1.15);
    R.color(0.48, 0.53, 0.66, 1); R.disc(x, y, r);
    R.color(0.1, 0.11, 0.16, 1); R.disc(x, y, r * 0.4);
  }
  function rigging(g) {
    if (rigFor !== g.bricks || rigN !== g.bricks.length) { rigFor = g.bricks; rigN = g.bricks.length; rig = buildRig(g.bricks); }
    if (!rig.pend.length && !rig.tracks.length && !rig.axles.length) return;
    const oy = g.mine ? g.mine.scroll : 0;
    R.lit(R.gi ? 1 : 0);
    for (const pts of rig.tracks) {
      for (const [w, c] of [[7, [0.06, 0.07, 0.11, 0.9]], [2, [0.32, 0.37, 0.5, 0.7]]]) {
        R.color(c[0], c[1], c[2], c[3]);
        for (let i = 0; i + 3 < pts.length; i += 2) R.line(pts[i], pts[i + 1] + oy, pts[i + 2], pts[i + 3] + oy, w);
      }
    }
    // нить — до самого дальнего уцелевшего звена гирлянды
    for (const pd of rig.pend) {
      let far = null;
      for (const k of pd.bricks) if (k.alive && (!far || k.motion.l > far.motion.l)) far = k;
      const py = pd.y + oy;
      if (far) {
        R.color(0.05, 0.05, 0.08, 0.35); R.line(pd.x + 2, py + 3, far.x + 2, far.y + 3, 2);
        R.color(0.62, 0.66, 0.78, 0.9); R.line(pd.x, py, far.x, far.y, 1.6);
      }
      bolt(pd.x, py, 4.5);
    }
    for (const [x, y] of rig.axles) bolt(x, y + oy, 6);
    R.lit(0);
  }

  // ---------- Обломки ----------
  // Осколок d — вырезанный кусок кирпича d.k (shards.js): та же грань с тем же узором и те же фаски, что рисует
  // brick, только повёрнутые вместе с ним; вдоль излома — скол, где видно некрашеный камень. Место (x, y),
  // угол ang, масштаб sc, непрозрачность a; wet — густота плёнки воды над ним, film — её цвет.
  function shard(d, x, y, ang, sc, a, t, wet = 0, film = FILM) {
    const k = d.k, gi = R.gi, lit = LIT_BRICK, c = Math.cos(ang), s = Math.sin(ang);
    const mesh = d.mesh || (d.mesh = AK.Shards.mesh(k, d.piece));
    let [r, gg, b] = tint(k, t);
    if (!gi) { r *= FLAT; gg *= FLAT; b *= FLAT; }
    const glass = k.kind === 'glass', clear = glass || k.kind === 'crystal', mat = matOf(k), ou = k.phase * 83, ov = k.phase * 137;
    const fade = a * (glass ? 0.6 : k.kind === 'phase' ? 0.1 + 0.9 * k.vis : 1);
    const raw = AK.Shards.raw([r, gg, b]), dry = 1 - wet, fr = film[0] * wet, fg = film[1] * wet, fb = film[2] * wet;
    for (const q of mesh) {
      const nx = q.nx * c - q.ny * s, ny = q.nx * s + q.ny * c, l = nx * LX + ny * LY;
      if (q.part === 'face') {
        R.fade(glass ? fade * 0.55 : fade);
        R.lit(gi ? lit : 0, 0, 0, 1);
        const e = gi ? 0.8 : 0.9, m = gi ? 0.95 : 0.99; // край и середина — как у грани кирпича
        R.color(r * e * dry + fr, gg * e * dry + fg, b * e * dry + fb, 1);
        R.color2(r * m * dry + fr, gg * m * dry + fg, b * m * dry + fb, 1);
        R.shard(q, x, y, c, s, sc, LX, LY, gi ? 0.15 : 0.2, ou, ov, mat);
        continue;
      }
      R.fade(fade);
      if (q.part === 'bevel') {
        const plate = k.armor && k.armor[q.i], er = plate ? 0.6 : r, eg = plate ? 0.64 : gg, eb = plate ? 0.72 : b;
        const sh = mat ? (gi ? 0.8 : 0.9) : gi ? 0.72 + 0.4 * l : 0.6 + 0.55 * l, out = mat ? 2 : 4;
        R.lit(gi ? lit : 0, nx * out, ny * out, 1);
        R.color(er * sh * dry + fr, eg * sh * dry + fg, eb * sh * dry + fb, 1);
        R.shard(q, x, y, c, s, sc, 0, 0, 0, ou, ov, plate && mat ? R.MAT_METAL : mat);
      } else if (clear) {
        // кромка стекла ловит свет
        R.lit(0);
        R.color(0.75 + 0.25 * r, 0.75 + 0.25 * gg, 0.75 + 0.25 * b, (0.35 + 0.5 * Math.max(0, l)) * dry, 1);
        R.shard(q, x, y, c, s, sc, 0, 0, 0, ou, ov, 0);
      } else {
        const sh = (gi ? 0.72 : 0.66) + 0.46 * l;
        R.lit(gi ? lit : 0, nx * 3, ny * 3, 1);
        R.color(raw[0] * sh * dry + fr, raw[1] * sh * dry + fg, raw[2] * sh * dry + fb, 1);
        R.shard(q, x, y, c, s, sc, 0, 0, 0, ou, ov, mat);
      }
    }
    R.fade(1);
    R.lit(0);
  }
  function debris(g, t) {
    const own = AK.GeodeDraw.debris(g, t, filmOver); // осколки глыбы — со своим рисунком
    for (const d of g.debris) {
      if (own && d.k.pz?.geo != null) continue;
      if (d.k.flesh) { AK.FleshDraw.chunk(d, d.inW ? filmOver(d.x, d.y, 70) : 0); continue; }
      R.meat(false);
      shard(d, d.x, d.y, d.a, 1, 1, t, d.inW ? filmOver(d.x, d.y, 70) : 0);
      if (d.hot > 0) { // раскалён взрывом: от жёлтого до тёмно-красного
        const q = Math.min(1, d.hot);
        R.color(1, 0.45 * q, 0.08 * q * q, 0.4 * q, 1); R.fan(P.transform(d.local, d.x, d.y, d.a, d.world), d.x, d.y);
      }
    }
  }

  // Рыбка: между построениями лента едет за ней; на крутом повороте и в сальто строим каждый кадр
  function fishAt(f, i, t) {
    const tp = f.tape || (f.tape = R.tape());
    const turn = Math.abs(f.ang - tp.ang) > 0.12, grown = () => R.zoom(f.x, f.y, AK.Pals.grow(f.G), () => f.draw(underWater));
    if (due(tp, t, i, turn ? NaN : 0)) { tp.x = f.x; tp.y = f.y; tp.ang = f.ang; R.play(tp, true, grown); }
    else R.play(tp, false, grown, f.x - tp.x, f.y - tp.y);
  }

  // ---------- Вода ----------
  // Предмет в воде виден сквозь неё: сверху ложится плёнка цвета толщи, тем гуще, чем глубже.
  // span — на какой глубине (px ниже кромки) плёнка густеет до предела, shape — рисует очертание.
  const FILM = [0.03, 0.13, 0.16];
  const filmOver = (x, y, span) => clamp(Wt.depth(x, y) / span, 0, 0.7);
  function underWater(x, y, span, a, shape) {
    const k = filmOver(x, y, span) * a;
    if (k <= 0) return;
    R.lit(R.gi ? 0.6 : 0);
    R.color(FILM[0], FILM[1], FILM[2], k);
    shape();
    R.lit(0);
  }
  // Капли, упавшие на пол, — бусины с бликом сверху-слева; под всем остальным, высыхают
  function wetSpots() {
    for (const p of Wt.spots) {
      const a = p.t < 2.5 ? 1 : 1 - (p.t - 2.5) / 1.5;
      R.color(0, 0.01, 0.015, 0.35 * a); R.soft(p.x, p.y, p.r * 1.6);
      R.color(0.55, 0.8, 1, 0.22 * a, 1); R.disc(p.x - p.r * 0.3, p.y - p.r * 0.35, p.r * 0.38);
    }
  }
  // Капли над полом: z — высота, рисуем выше на экране и с тенью на полу
  function droplets() {
    for (const d of Wt.drops) {
      if (d.z > 3) { R.color(0, 0, 0, 0.22); R.disc(d.x + d.z * 0.12, d.y + d.z * 0.16, d.r * 0.9); }
    }
    for (const d of Wt.drops) {
      R.color(0.62, 0.85, 1, 0.75, 1); R.disc(d.x, d.y - d.z * 0.5, d.r);
      R.color(0.5, 0.75, 1, 0.12, 1); R.soft(d.x, d.y - d.z * 0.5, d.r * 3);
    }
  }
  // Ракетка на воде, как лодка: ниже ватерлинии корпус виден сквозь толщу. Плёнка начинается с нуля и густеет
  // с глубиной, так что самой линии воды на корпусе не видно. У борта вода взбирается на него на MEN px (мениск;
  // на ходу у носа выше, у кормы ниже — так же изгибается и кромка в FS_BG).
  const MEN = 2.5;
  const hullV = p => clamp(p.vx / 800, -1.5, 1.5);
  const waterline = (p, x, v) => Wt.shoreAt(x) - MEN * Math.max(1 + clamp((x - p.x) / (p.hw + p.r), -1, 1) * v, 0.2);
  const hullHalf = (p, x) => { const a = Math.abs(x - p.x) - p.hw; return a <= 0 ? p.r : Math.sqrt(Math.max(0, p.r * p.r - a * a)); };
  const filmA = dz => 0.5 * (1 - Math.exp(-Math.max(dz, 0) / 8));
  function hullInWater(g) {
    const p = g.paddle;
    return Wt.on && p.y + p.r > Wt.shoreAt(p.x) - MEN ? [p.x, p.y, p.hw, p.r, MEN, hullV(p)] : null;
  }
  function paddleWater(g) {
    const p = g.paddle, v = hullV(p), ext = p.hw + p.r, N = 2, half = g.cav ? AK.Cavalry.keel : hullHalf; // у катера кавалерии днище своё
    if (waterline(p, p.x, v) > p.y + p.r) return;
    R.lit(R.gi ? 0.6 : 0);
    for (let x = p.x - ext; x < p.x + ext - 0.01; x += N) {
      const xa = x, xb = Math.min(x + N, p.x + ext), xm = (xa + xb) / 2;
      const ha = half(p, xa), hb = half(p, xb), hm = half(p, xm);
      const ya = waterline(p, xa, v), yb = waterline(p, xb, v), ym = (ya + yb) / 2;
      // под водой: от ватерлинии до днища
      const ba = p.y + ha, bb = p.y + hb, ta = Math.min(Math.max(ya, p.y - ha), ba), tb = Math.min(Math.max(yb, p.y - hb), bb);
      if (ta < ba || tb < bb) {
        R.color(FILM[0], FILM[1], FILM[2], filmA(Math.max(ym, p.y - hm) - ym));
        R.color2(FILM[0], FILM[1], FILM[2], filmA(p.y + hm - ym));
        R.quadG(xa, ta, xb, tb, xb, bb, xa, ba);
      }
    }
    R.lit(0);
  }

  // ---------- Очки за осколки ----------
  // Цифры — неоновый семисегментный индикатор: шрифта в WebGL нет, а отрезками они рисуются просто.
  const SEG = { a: [0, 0, 1, 0], b: [1, 0, 1, 0.5], c: [1, 0.5, 1, 1], d: [0, 1, 1, 1], e: [0, 0.5, 0, 1], f: [0, 0, 0, 0.5], g: [0, 0.5, 1, 0.5] };
  const DIGITS = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
  // Сегмент: ореол цвета осколка и светлая сердцевина
  function segLine(x0, y0, x1, y1, h, c, a) {
    R.color(c[0], c[1], c[2], 0.28 * a, 1); R.line(x0, y0, x1, y1, h * 0.26);
    R.color(Math.min(1, c[0] * 0.4 + 0.65), Math.min(1, c[1] * 0.4 + 0.65), Math.min(1, c[2] * 0.4 + 0.65), a, 1);
    R.line(x0, y0, x1, y1, h * 0.12);
  }
  // Строка из цифр и «+» с центром (cx, cy) и высотой знака h
  function segText(str, cx, cy, h, c, a) {
    const w = h * 0.55, sp = h * 0.3, gap = h * 0.02;
    const cw = ch => (ch === '1' ? w * 0.2 : w); // единица — одна палочка, узкая
    let x = cx - (str.split('').reduce((s, ch) => s + cw(ch), 0) + (str.length - 1) * sp) / 2;
    const y = cy - h / 2;
    for (const ch of str) {
      if (ch === '+') {
        segLine(x, y + h * 0.5, x + w, y + h * 0.5, h, c, a);
        segLine(x + w * 0.5, y + h * 0.5 - w * 0.5, x + w * 0.5, y + h * 0.5 + w * 0.5, h, c, a);
      } else if (ch === '1') segLine(x + w * 0.1, y, x + w * 0.1, y + h, h, c, a);
      else for (const sg of DIGITS[ch.charCodeAt(0) - 48]) {
        const q = SEG[sg];
        const x0 = x + q[0] * w, y0 = y + q[1] * h, x1 = x + q[2] * w, y1 = y + q[3] * h;
        const l = Math.hypot(x1 - x0, y1 - y0), ux = ((x1 - x0) / l) * gap, uy = ((y1 - y0) / l) * gap;
        segLine(x0 + ux, y0 + uy, x1 - ux, y1 - uy, h, c, a);
      }
      x += cw(ch) + sp;
    }
  }
  // Надпись всплывает над ракеткой (или над сбитым монстром) и держится, пока идут поимки; с серией цифры крупнее
  function popups(g) {
    const y0 = g.paddle.y - g.paddle.r - 20 * g.size.item;
    // новые — в конце списка: прежняя цифра над ракеткой уступает им место, а не просвечивает сквозь них
    let low = Infinity;
    for (let i = g.popups.length - 1; i >= 0; i--) {
      const q = g.popups[i];
      const a = q.t < 0.7 ? 1 : Math.max(0, 1 - (q.t - 0.7) / 0.4);
      const h = (17 + Math.min(q.n, 12) * 0.6) * g.size.item * (1 + 0.3 * Math.exp(-q.t * 14));
      let y = (q.y ?? y0) - 48 * (1 - Math.exp(-q.age * 3));
      if (q.y === undefined) { y = Math.min(y, low - h * 1.35); low = y; }
      const c = q.color, x = clamp(q.x, g.L + 50, g.R - 50);
      segText('+' + q.v, x, y, h * 0.9, c, a * 0.5); // вполсилы: ярче всех на поле — мяч
    }
  }

  // ---------- Магнит ----------
  // Над ракеткой сходятся к ней световые дуги, а от каждого мяча, которого она тянет, к ней бегут точки
  function magnetFx(g, t) {
    const m = g.magnet;
    if (m < 0.02) return;
    const p = g.paddle, c = g.lv.c2, top = p.y - p.r;
    R.color(c[0], c[1], c[2], 0.14 * m, 1); R.soft(p.x, top, p.hw * 1.5);
    for (let i = 0; i < 3; i++) {
      const f = (t * 1.6 + i / 3) % 1, h = 6 + 52 * (1 - f), w = p.hw + p.r + 30 * (1 - f);
      R.color(c[0], c[1], c[2], m * 0.7 * f * (1 - f) * 4 * 0.45, 1);
      let px = p.x - w, py = top;
      for (let s = 1; s <= 10; s++) {
        const a = Math.PI * (1 - s / 10), x = p.x + Math.cos(a) * w, y = top - Math.sin(a) * h;
        R.line(px, py, x, y, 2); px = x; py = y;
      }
    }
    const lr = 0.5 + 0.5 * c[0], lg = 0.5 + 0.5 * c[1], lb = 0.5 + 0.5 * c[2];
    for (const b of g.balls) {
      if (b.stuck || b.y > p.y) continue;
      const dx = clamp(b.x, p.x - p.hw, p.x + p.hw) - b.x, dy = top - b.y, d = Math.hypot(dx, dy);
      const n = Math.min(14, Math.floor(d / 26));
      for (let i = 0; i < n; i++) {
        const u = (i + ((t * 2.2) % 1)) / n;
        R.color(lr, lg, lb, m * 0.9 * Math.sin(Math.PI * u), 1);
        R.disc(b.x + dx * u, b.y + dy * u, 2.3);
      }
    }
  }

  // ---------- Ракетка ----------
  function paddle(g, t) {
    const p = g.paddle;
    AK.Looks.draw(AK.Badges.worn, g, t);
    if (g.pw.laser > 0) guns(p);
    AK.Sticky.draw(g, t);
    afflict(p, t);
  }
  function guns(p) {
    const q = p.r / 11;
    for (const side of [-1, 1]) {
      const ex = p.x + side * p.hw;
      R.lit(R.gi ? 0.85 : 0);
      R.color(0.25, 0.28, 0.35, 1); R.rect(ex - 3.5 * q, p.y - p.r - 7 * q, 7 * q, 9 * q);
      R.lit(0);
      R.color(1, 0.35, 0.35, 0.9, 1); R.rect(ex - 1.5 * q, p.y - p.r - 8 * q, 3 * q, 3 * q);
    }
  }
  // Что с ракеткой случилось: камень, лава, разряд — поверх любого вида
  function afflict(p, t) {
    // окаменевшая взглядом Горгоны: серый камень поверх корпуса, крапины, а к концу — трещины; пока взгляд
    // только держится на ней, камень наползает полупрозрачно
    const stoneA = p.stone > 0 ? Math.min(1, (p.stone0 - p.stone) / 0.15) : 0.75 * Math.min(1, p.stare / p.stareMax);
    if (stoneA > 0) {
      const a = stoneA, end = p.stone > 0 ? 1 - Math.min(1, p.stone / 0.7) : 0;
      R.lit(R.gi ? 0.85 : 0);
      R.color(0.46, 0.45, 0.43, a); R.color2(0.8, 0.79, 0.75, a);
      R.polyShade(capsule(p.x, p.y, p.hw, p.r + 0.6, cap), p.x, p.y - p.r * 0.35, LX, LY, 0.35);
      R.lit(0);
      for (let i = 0; i < 18; i++) {
        R.color(0.18, 0.18, 0.17, 0.55 * a);
        R.disc(p.x + (hash(i * 1.7) * 2 - 1) * (p.hw + p.r * 0.4), p.y + (hash(i * 3.1 + 5) * 2 - 1) * p.r * 0.6, 0.8 + hash(i + 0.5) * 1.2);
      }
      for (let i = 0; i < 4 && end > 0; i++) {
        let x = p.x + (hash(i + 9) * 2 - 1) * p.hw, y = p.y - p.r;
        R.color(0.06, 0.06, 0.06, a);
        for (let j = 0; j < Math.ceil(4 * end); j++) { const nx = x + (hash(i * 7 + j) * 2 - 1) * 5, ny = y + 5.5; R.line(x, y, nx, ny, 1.2); x = nx; y = ny; }
      }
    }
    AK.Gear.crust(p, t);
    // оглушённая снарядом босса: голубой отсвет и треск разрядов вдоль корпуса
    if (p.stun > 0) {
      const a = Math.min(1, p.stun / 0.4);
      R.lit(0);
      R.color(0.5, 0.8, 1, 0.3 * a, 1); R.poly(capsule(p.x, p.y, p.hw, p.r, cap));
      for (let i = 0; i < 3; i++) {
        let x = p.x + (Math.random() * 2 - 1) * p.hw, y = p.y + (Math.random() * 2 - 1) * p.r;
        const dir = Math.random() < 0.5 ? -1 : 1;
        for (let j = 0; j < 5; j++) {
          const nx = x + dir * (6 + Math.random() * 10), ny = clamp(p.y + (Math.random() * 2 - 1) * (p.r + 7), p.y - p.r - 8, p.y + p.r + 8);
          R.color(0.5, 0.8, 1, 0.3 * a, 1); R.line(x, y, nx, ny, 4);
          R.color(0.85, 0.95, 1, a, 1); R.line(x, y, nx, ny, 1.3);
          x = nx; y = ny;
        }
      }
    }
  }

  // ---------- Снаряды босса ----------
  // Огонь змея — раскалённый шар (шлейф пламени — частицы из game.js), споры медузы пульсируют кольцом,
  // разряды ската — короткие вытянутые молнии
  // Снаряды новых боссов. ux, uy — куда летит; точка (вдоль, поперёк) — в sp
  let ux = 0, uy = 1, sx0 = 0, sy0 = 0;
  const sp = (a, b) => [sx0 + ux * a - uy * b, sy0 + uy * a + ux * b];
  const tri3 = (a, b, c) => R.tri(a[0], a[1], b[0], b[1], c[0], c[1]);
  const heading = (s, a = Math.atan2(s.vy, s.vx)) => { ux = Math.cos(a); uy = Math.sin(a); sx0 = s.x; sy0 = s.y; };
  const SHOT = {
    // светящийся малёк: виляет хвостом
    fry(s, c, t) {
      const w = Math.cos(s.t * 5.5 + s.ph); // куда его сейчас сносит
      heading(s, Math.atan2(s.vy, s.vx + w * 90));
      const q = Math.sin(t * 22 + s.ph) * 3.4;
      R.color(c[0], c[1], c[2], 0.42, 1); R.soft(s.x, s.y, 27);
      R.color(c[0] * 0.6, c[1] * 0.75, c[2] * 0.85, 1); tri3(sp(-5, 0), sp(-15, 5.5 + q), sp(-15, -5.5 + q));
      R.color(c[0], c[1], c[2], 1); R.poly([].concat(sp(11, 0), sp(4, 5.4), sp(-4, 4.4), sp(-9, 0), sp(-4, -4.4), sp(4, -5.4)));
      R.color(1, 1, 1, 0.9, 1); { const a = sp(8, 0), b = sp(-6, 0); R.line(a[0], a[1], b[0], b[1], 1.6); }
      for (const d of [-2.6, 2.6]) { const e = sp(5.5, d); R.color(0, 0.05, 0.08, 1); R.disc(e[0], e[1], 1.5); }
    },
    // перо: планирует, поворачиваясь за своим качанием
    feather(s, c, t) {
      const w = Math.cos(s.t * 2.3 + s.ph);
      heading(s, Math.PI / 2 - w * 0.95);
      R.color(c[0], c[1], c[2], 0.32, 1); R.soft(s.x, s.y, 30);
      for (const d of [-1, 1]) {
        R.color(c[0] * (d < 0 ? 0.65 : 1), c[1] * (d < 0 ? 0.65 : 1), c[2] * (d < 0 ? 0.65 : 1), 0.95);
        const a = sp(20, 0), b = sp(9, 6 * d), e = sp(-6, 6.5 * d), f = sp(-16, 2 * d), o = sp(-16, 0);
        R.quad(a[0], a[1], b[0], b[1], e[0], e[1], o[0], o[1]); tri3(e, f, o);
      }
      const p = sp(21, 0), q = sp(-24, 0);
      R.color(1, 1, 1, 0.85, 1); R.line(p[0], p[1], q[0], q[1], 1.4);
    },
    // ядро-призрак: чёрный чугун в зелёном огне
    ball(s, c, t) {
      heading(s);
      for (let i = 4; i > 0; i--) { const a = sp(-i * 7, Math.sin(t * 19 + i * 1.7) * 2.2 * i * 0.6); R.color(c[0], c[1], c[2], 0.34 - i * 0.055, 1); R.soft(a[0], a[1], 20 - i * 2.4); }
      R.color(c[0], c[1], c[2], 0.6, 1); R.soft(s.x, s.y, 24);
      R.color(0.13, 0.19, 0.18, 1); R.sphere(s.x, s.y, 9);
      R.color(c[0], c[1], c[2], 0.7, 1); R.ring(s.x, s.y, 9.6, 0.16);
    },
    // чернила: дрожащая капля с хвостом
    ink(s, c, t) {
      heading(s);
      R.color(c[0], c[1], c[2], 0.5, 1); R.soft(s.x, s.y, 30);
      for (let i = 5; i >= 0; i--) { const a = sp(-i * 5.5, Math.sin(t * 15 + i) * 1.2 * i * 0.6); R.color(0.09, 0.03, 0.18, 1); R.disc(a[0], a[1], (10.5 - i * 1.55) * (1 + 0.06 * Math.sin(t * 21 + i))); }
      const h = sp(2, -3.4); R.color(0.8, 0.6, 1, 0.85, 1); R.disc(h[0], h[1], 2.4);
    },
    // камень из короны: кувыркается, светлая грань всегда к свету, в трещинах голубой ток
    rock(s, c) {
      const a = s.t * 4 + s.ph, id = Math.floor(s.ph * 9), v = [], w = [], n = 7;
      for (let i = 0; i < n; i++) {
        const q = a + (i / n) * U.TAU, r = 14.5 * (0.84 + 0.28 * hash(i + id)), x = Math.cos(q) * r, y = Math.sin(q) * r;
        v.push(s.x + x, s.y + y); w.push(s.x + LX * 3 + x * 0.7, s.y + LY * 3 + y * 0.7);
      }
      R.color(c[0], c[1], c[2], 0.6, 1); R.soft(s.x, s.y, 38);
      R.color(0.3, 0.36, 0.38, 1); R.poly(v);
      R.color(0.62, 0.68, 0.67, 1); R.poly(w);
      for (let i = 0; i < n; i++) { const e = ((i + 1) % n) * 2; R.color(c[0], c[1], c[2], 0.85, 1); R.line(v[i * 2], v[i * 2 + 1], v[e], v[e + 1], 1.3); }
      for (const i of [0, 3, 5]) { // трещины от середины, с изломом
        const x = s.x + (v[i * 2] - s.x) * 0.45 + 2.5 * Math.sin(a + i), y = s.y + (v[i * 2 + 1] - s.y) * 0.45 - 2.5 * Math.cos(a + i);
        R.color(c[0] * 0.5, c[1] * 0.9, c[2], 1, 1); R.line(s.x, s.y, x, y, 1.8); R.line(x, y, v[i * 2], v[i * 2 + 1], 1.3);
      }
    },
  };
  function shots(g, t) {
    R.lit(0);
    for (const s of g.shots) {
      const c = s.col;
      if (s.kind === 'fire') {
        const fl = 0.85 + 0.15 * Math.sin(t * 31 + s.x);
        R.color(1, 0.45, 0.1, 0.55, 1); R.soft(s.x, s.y, s.r * 3.4 * fl);
        R.color(1, 0.72, 0.3, 1, 1); R.disc(s.x, s.y, s.r * 0.9);
        R.color(1, 1, 0.85, 1, 1); R.disc(s.x, s.y, s.r * 0.45);
      } else if (s.kind === 'spore') {
        const pu = 0.5 + 0.5 * Math.sin(s.t * 9);
        R.color(c[0], c[1], c[2], 0.4, 1); R.soft(s.x, s.y, s.r * (3 + pu));
        R.color(c[0], c[1], c[2], 0.9, 1); R.ring(s.x, s.y, s.r * (1.15 + 0.25 * pu), 0.28);
        R.color(0.5 + c[0] * 0.5, 0.5 + c[1] * 0.5, 0.5 + c[2] * 0.5, 1, 1); R.disc(s.x, s.y, s.r * 0.5);
      } else if (s.kind === 'bomb') {
        AK.Crew.drawBomb(s, t);
      } else if (SHOT[s.kind]) {
        SHOT[s.kind](s, c, t);
      } else {
        const sp = Math.hypot(s.vx, s.vy) || 1, dx = s.vx / sp, dy = s.vy / sp;
        R.color(c[0], c[1], c[2], 0.5, 1); R.soft(s.x, s.y, s.r * 3);
        AK.Rays.bolt(s.x + dx * 3, s.y + dy * 3, dx, dy, t, { col: c, l: 36, w: s.r * 0.8, seed: s.x * 0.1 });
      }
    }
  }

  // ---------- Мячи ----------
  // Мяч должно быть видно всегда: он поверх огня, искр и очков, а под ним и под хвостом — тёмная подложка. На тёмном
  // её не заметно, на светлом (фонтан, вспышка, молния) белый мяч сидит в тёмном кольце.
  const INK = [0, 0.012, 0.05];
  function balls(g, t) {
    for (const b of g.balls) {
      if (b.grip?.hide) continue;
      const tr = b.trail, m = tr.length / 2;
      for (let i = m % 2; i < m; i += 2) { const k = (i + 1) / m; R.color(...INK, 0.34 * k * k); R.soft(tr[i * 2], tr[i * 2 + 1], b.r * (0.9 + 1.7 * k)); }
      R.color(...INK, 0.8); R.soft(b.x, b.y, b.r * 3.1);
      R.color(...INK, 0.92); R.disc(b.x, b.y, b.r + 3.6);
    }
    const S = AK.S, kt = 0.5 * S.ballTrail, kh = 0.47 * S.ballHalo, kb = S.ballBright; // см. settings.js
    for (const b of g.balls) {
      if (b.grip?.hide) continue; // в стволе пушки
      const fire = g.ablaze(b), keen = b.keen > 0, col = fire ? [1, 0.55, 0.2] : keen ? [1, 0.88, 0.5] : [0.16, 0.82, 1]; // заострённый (flow.js) — бело-золотой
      // e — доля пути до следующей точки хвоста (в замедлении): старые точки за это время тускнеют, а у мяча
      // проступает новая
      const tr = b.trail, m = kt > 0 ? tr.length / 2 : 0, e = m ? Math.min(1, b.tt * 120) : 0, full = m >= 18;
      for (let i = 0; i < m; i++) {
        const k = full ? (i + 1 - e) / m : (i + 1) / (m + e);
        R.color(col[0], col[1], col[2], kt * k * k, 1);
        R.soft(tr[i * 2], tr[i * 2 + 1], b.r * (0.5 + 1.1 * k));
      }
      if (e > 0) { R.color(col[0], col[1], col[2], kt * e, 1); R.soft(b.x, b.y, b.r * 1.6); }
      if (kh > 0) { R.color(col[0], col[1], col[2], kh, 1); R.soft(b.x, b.y, b.r * 3.4); }
      if (fire) { R.color(1, 0.36, 0.06, 0.6, 1); R.soft(b.x, b.y, b.r * 3.2); R.color(kb, 0.88 * kb, 0.62 * kb, 1); } else R.color(0.9 * kb, 0.94 * kb, kb, 1);
      R.sphere(b.x, b.y, b.r);
      R.color(col[0] * kb, col[1] * kb, col[2] * kb, 0.95, 1);
      R.ring(b.x, b.y, b.r + 1.5, 0.17);
      for (const off of [0, Math.PI]) {
        const a = b.ang + off;
        R.color(0.08, 0.15, 0.35, 0.55);
        R.disc(b.x + Math.cos(a) * b.r * 0.55, b.y + Math.sin(a) * b.r * 0.55, b.r * 0.2);
      }
      // заострённый: впереди — клин, такой он летит, пока не пробьёт свои кирпичи
      if (keen) {
        const v = Math.hypot(b.vx, b.vy) || 1, ux = b.vx / v, uy = b.vy / v, r = b.r, q = 1 + 0.12 * Math.sin(t * 34);
        R.color(1, 0.66, 0.16, 0.8, 0.5); R.tri(b.x + ux * r * 3.1 * q, b.y + uy * r * 3.1 * q, b.x - uy * r * 1.7, b.y + ux * r * 1.7, b.x + uy * r * 1.7, b.y - ux * r * 1.7);
        R.color(1, 0.9, 0.55, 0.75, 0.5); R.tri(b.x + ux * r * 2.4 * q, b.y + uy * r * 2.4 * q, b.x - uy * r * 0.8, b.y + ux * r * 0.8, b.x + uy * r * 0.8, b.y - ux * r * 0.8);
      }
      // огненный мяч «Классики»: вокруг кружат угольки — столько кирпичей он ещё прожжёт
      const coals = b.heat || Math.ceil((b.torch || 0) / 0.9); // у огня феникса — сколько ему ещё гореть
      for (let i = 0; i < coals; i++) {
        const a = t * 5.2 + (i / coals) * Math.PI * 2, x = b.x + Math.cos(a) * b.r * 2.1, y = b.y + Math.sin(a) * b.r * 2.1;
        R.color(1, 0.45, 0.1, 0.7, 1); R.soft(x, y, b.r * 1.1);
        R.color(1, 0.9, 0.55, 1); R.disc(x, y, b.r * 0.3);
      }
      if (b.inW) underWater(b.x, b.y, 90, 1, () => R.disc(b.x, b.y, b.r));
      if (b.stuck && !b.held && !g.demo && !g.focus) { // с липкой ракетки — луч (sticky.js)
        const a = AK.Sticky.angle(g, b);
        for (let i = 1; i <= 7; i++) {
          const d = 14 + i * 14;
          R.color(col[0], col[1], col[2], (0.5 * (8 - i)) / 7 * (0.6 + 0.4 * Math.sin(t * 6 - i)), 1);
          R.disc(b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, 2);
        }
      }
    }
  }

  // ---------- Бонусы ----------
  // q — во сколько раз крупнее обычного
  function icon(type, x, y, q) {
    const tri = (...v) => R.tri(...v.map((c, i) => (i % 2 ? y : x) + c * q)), rect = (dx, dy, w, h) => R.rect(x + dx * q, y + dy * q, w * q, h * q);
    R.color(1, 1, 1, 0.95);
    switch (type) {
      case 'expand': tri(-10, 0, -4, -4.5, -4, 4.5); tri(10, 0, 4, 4.5, 4, -4.5); rect(-4, -1, 8, 2); break;
      case 'multi': for (const dx of [-6.5, 0, 6.5]) R.disc(x + dx * q, y, 2.6 * q); break;
      case 'slow': rect(-5, -4.5, 3.2, 9); rect(1.8, -4.5, 3.2, 9); break;
      case 'laser': rect(-5, -2, 2, 7); rect(3, -2, 2, 7); tri(-6.5, -2, -1.5, -2, -4, -6.5); tri(1.5, -2, 6.5, -2, 4, -6.5); break;
      case 'fire': R.poly([x, y - 7 * q, x + 4.5 * q, y + 0.5 * q, x, y + 5.5 * q, x - 4.5 * q, y + 0.5 * q]); break;
      case 'life': rect(-5.5, -1.6, 11, 3.2); rect(-1.6, -5.5, 3.2, 11); break;
      case 'sticky': AK.Sticky.icon(R, x, y, q); break;
    }
  }
  // ---------- Золото (game.js) ----------
  // Самородок — округлый многогранник с гребнем не по центру: грани от гребня к рёбрам освещены каждая по своему
  // наклону, верхние — до белого блика, и на гребне иногда вспыхивает искра. Вокруг — тёплый ореол. Золотой
  // кирпич — тёмный камень, в который вросли крупные самородки (один в середине, остальные по краям) в тёмных
  // лунках. Выпавший самородок кувыркается; подскакивая к нам (c.z), он крупнее, ярче и отбрасывает тень на поле;
  // пойманный вздувается и влетает в ракетку. Куски кирпичей, которые едят рыбки, — такие же, но цвета кирпича.
  const GOLD = [1, 0.74, 0.24];
  const rnd = (a, b) => a + Math.random() * (b - a);
  // Форма вокруг (0, 0) радиуса около r: вершины по кругу с небольшим разбросом, чуть вытянута вдоль случайной оси
  function nugget(r, rough = 1) {
    const n = 7 + ((Math.random() * 3) | 0), rot = rnd(0, Math.PI * 2), e = rnd(1, 1 + 0.4 * rough), pts = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const a = rot + ((i + rnd(-0.25, 0.25)) / n) * Math.PI * 2, l = r * rnd(1 - 0.3 * rough, 1.05);
      const x = Math.cos(a - rot) * l * e, y = Math.sin(a - rot) * l / e;
      pts[i * 2] = x * Math.cos(rot) - y * Math.sin(rot); pts[i * 2 + 1] = x * Math.sin(rot) + y * Math.cos(rot);
    }
    return { pts, ax: rnd(-0.3, 0.1) * r, ay: rnd(-0.35, 0) * r, ph: rnd(0, 40) };
  }
  function nuggetsOf(k) {
    if (k.nug) return k.nug;
    const v = k.inset, n = v.length / 2, q = inradius(k), cnt = 3 + ((Math.random() * 3) | 0);
    k.nug = [];
    for (let m = 0; m < cnt; m++) {
      // точка в треугольнике (центр, вершина i, вершина i+1): крупный — ближе к середине, остальные — до фаски
      const i = (Math.random() * n) | 0, j = (i + 1) % n, lim = m === 0 ? 0.2 : 0.8;
      let a = Math.random(), b = Math.random();
      if (a + b > 1) { a = 1 - a; b = 1 - b; }
      const g = nugget(q * (m === 0 ? rnd(0.85, 0.95) : rnd(0.5, 0.65)), 0.8);
      g.x = (a * v[i * 2] + b * v[j * 2]) * lim; g.y = (a * v[i * 2 + 1] + b * v[j * 2 + 1]) * lim;
      k.nug.push(g);
    }
    return k.nug;
  }
  const NW = new Float32Array(32), NS = new Float32Array(32);
  // Самородок g в (x, y), повёрнут на (c, sn), масштаб s, непрозрачность a, цвет col; socket — с лункой;
  // glow — сила ореола и бликов (1 — золото, 0 — без них)
  function goldShape(g, x, y, c, sn, s, a, t, gi, socket, col = GOLD, glow = 1) {
    const p = g.pts, n = p.length / 2;
    for (let i = 0; i < n; i++) {
      NW[i * 2] = x + (p[i * 2] * c - p[i * 2 + 1] * sn) * s;
      NW[i * 2 + 1] = y + (p[i * 2] * sn + p[i * 2 + 1] * c) * s;
    }
    const ax = x + (g.ax * c - g.ay * sn) * s, ay = y + (g.ax * sn + g.ay * c) * s;
    if (socket) {
      // лунка: тень от самородка вниз-вправо и тёмный ободок вокруг
      R.color(0.04, 0.025, 0.01, 0.8 * a);
      const o = 2 * s, w = 1.25;
      for (let i = 0; i < n; i++) { NS[i * 2] = x + (NW[i * 2] - x) * w - LX * o; NS[i * 2 + 1] = y + (NW[i * 2 + 1] - y) * w - LY * o; }
      R.poly(NS.subarray(0, n * 2));
    }
    if (glow > 0) {
      R.lit(0);
      const r = Math.hypot(p[0], p[1]) * s;
      R.color(col[0], col[1] * 0.85, col[2] * 0.5, 0.32 * glow * a * (1 - 0.65 * R.solo), 1); R.soft(x, y, r * 3.2); // золото, щит и рыбка у головы босса вместе с лучом выгорали бы
      R.lit(gi ? 0.4 : 0, 0, 0, 1);
    }
    let best = -2, bx = ax, by = ay;
    for (let i = 0; i < n; i++) {
      const j = i + 1 < n ? i + 1 : 0, x0 = NW[i * 2], y0 = NW[i * 2 + 1], x1 = NW[j * 2], y1 = NW[j * 2 + 1];
      let dx = (x0 + x1) / 2 - ax, dy = (y0 + y1) / 2 - ay;
      const l = Math.hypot(dx, dy) || 1, d = (dx * LX + dy * LY) / l;
      // освещённые грани светлеют к белому, теневые темнеют в красноватый
      const sh = (0.7 + 0.55 * d) * (0.9 + 0.2 * hash(g.ph + i)), hi = 0.65 * glow * Math.max(0, d) ** 2.5;
      R.color(col[0] * sh + hi, col[1] * sh * (d < 0 ? 0.92 : 1) + hi, col[2] * sh * (d < 0 ? 0.7 : 1) + hi * 0.75, a);
      R.tri(ax, ay, x0, y0, x1, y1);
      if (d > best) { best = d; bx = (ax + x0) / 2; by = (ay + y0) / 2; }
    }
    if (glow <= 0) return;
    // блик на гребне и искра: редко и коротко, у грани, обращённой к свету
    R.lit(0);
    R.color(1, 0.98, 0.85, 0.55 * glow * a, 1); R.disc(bx, by, 1.1 * s);
    const u = Math.max(0, Math.sin(t * 1.1 + g.ph)) ** 20;
    if (u > 0.02) {
      const z = (3 + 6 * u) * s;
      R.color(1, 0.97, 0.8, 0.9 * u * a, 1); R.line(bx - z, by, bx + z, by, 1.1); R.line(bx, by - z, bx, by + z, 1.1);
      R.color(1, 0.85, 0.5, 0.5 * u * a, 1); R.soft(bx, by, z * 1.4);
    }
    R.lit(gi ? LIT_BRICK : 0, 0, 0, 1);
  }
  function socket(g, x, y, c, sn, s) {
    const p = g.pts, n = p.length / 2;
    for (const [w, r, a] of [[0.74, 0.05, 0.9], [0.52, 0.13, 0.8]]) {
      for (let i = 0; i < n; i++) { NS[i * 2] = x + (p[i * 2] * c - p[i * 2 + 1] * sn) * s * w + (r > 0.1 ? 1.6 * s : 0); NS[i * 2 + 1] = y + (p[i * 2] * sn + p[i * 2 + 1] * c) * s * w + (r > 0.1 ? 1.8 * s : 0); }
      R.color(r, r * 0.8, r * 0.6, a); R.poly(NS.subarray(0, n * 2));
    }
  }
  function nuggets(k, s, t, gi) {
    const c = Math.cos(k.ang), sn = Math.sin(k.ang);
    if (gi) R.lit(0.4, 0, 0, 1); // золото светится само сильнее кирпича
    // часть уже вытянула медуза (crew.js): на их месте пустые лунки
    const ns = nuggetsOf(k), left = k.food ? Math.ceil(ns.length * (1 - k.took / AK.Crew.LOAD)) : 0;
    ns.forEach((g, i) => { if (i >= left) socket(g, k.x + (g.x * c - g.y * sn) * s * 0.8, k.y + (g.x * sn + g.y * c) * s * 0.8, c, sn, s); }); // лунки не торчат за край
    for (const g of ns) if (ns.indexOf(g) < left) goldShape(g, k.x + (g.x * c - g.y * sn) * s, k.y + (g.x * sn + g.y * c) * s, c, sn, s, 1, t, gi, true, GOLD, 0.75);
    R.lit(gi ? LIT_BRICK : 0, 0, 0, 1);
  }
  // Выпавшее золото и куски кирпичей; над рыбкой, которая уже ела, — точки: сколько съела из скольких нужно
  function crumbs(g, t) {
    const [BUB, FLY] = g.PICK;
    R.lit(0);
    for (const c of g.food) {
      if (c.bit) { // кусок кирпича: размокая, сжимается до размера, который рыбка проглотит
        const z = U.lerp(1, Math.min(1, (c.r * 1.5) / Math.sqrt(c.piece.area / Math.PI)), U.smooth(clamp(c.t / 0.8, 0, 1)));
        shard(c, c.x, c.y, c.rot, z, c.a, t);
        if (c.inW) underWater(c.x, c.y, 60, c.a, () => R.disc(c.x, c.y, c.r * 1.2));
        continue;
      }
      if (!c.shape) c.shape = nugget(c.r * 1.15, c.r > 4 ? 0.7 : 1);
      // подскок: крупнее и тень на поле вниз-вправо, тем дальше, чем выше
      let s = 1 + c.z / 110;
      if (c.pick) {
        const u = c.pick / BUB, v = (c.pick - BUB) / FLY;
        s *= u < 1 ? 1 + 0.75 * Math.sin(u * Math.PI * 0.5) : 1.75 - 1.1 * clamp(v, 0, 1);
      }
      const x = c.x, y = c.y - c.z * 0.35;
      if (c.z > 1 && !c.inW) {
        R.color(0, 0, 0, 0.3 * clamp(c.z / 30, 0, 1) * c.a); R.soft(c.x - LX * c.z * 0.5, c.y - LY * c.z * 0.4, c.r * 2.2);
      }
      const cos = Math.cos(c.rot || 0), sin = Math.sin(c.rot || 0);
      const bright = 1 + 0.6 * clamp(c.z / 40, 0, 1) + (c.pick ? 0.8 : 0);
      goldShape(c.shape, x, y, cos, sin, s, c.a, t, false, false, GOLD, bright);
      R.lit(0);
      if (c.inW) underWater(c.x, c.y, 60, c.a, () => R.poly(NW.subarray(0, c.shape.pts.length)));
    }
  }
  function feedPips(g) {
    for (const f of g.fishes) {
      if (f.left > 0 || !f.food) continue;
      const n = g.FEED, [x, y0] = AK.Pals.grown(f, 6), x0 = x - (n - 1) * 4.5, y = y0 - 26 * AK.Pals.grow(g);
      for (let i = 0; i < n; i++) {
        if (i < f.food) { R.color(1, 0.8, 0.3, 0.9, 1); R.disc(x0 + i * 9, y, 2.6); }
        else { R.color(1, 1, 1, 0.28); R.disc(x0 + i * 9, y, 1.9); }
      }
    }
  }
  function pill(type, x, y, q) {
    const c = AK.G.PU_COLORS[type];
    R.lit(R.gi ? 0.55 : 0);
    R.color(c[0] * 0.35, c[1] * 0.35, c[2] * 0.35, 1);
    R.poly(capsule(x, y, 9 * q, 9.5 * q, cap));
    R.color(c[0] * 0.75, c[1] * 0.75, c[2] * 0.75, 1);
    R.color2(Math.min(1, c[0] * 1.15), Math.min(1, c[1] * 1.15), Math.min(1, c[2] * 1.15), 1);
    R.polyShade(capsule(x, y, 9 * q, 7.8 * q, cap), x, y - 2 * q, LX, LY, 0.4);
    R.lit(0);
    icon(type, x, y, q);
  }
  function powerups(g, t) {
    for (const u of g.powerups) {
      const c = g.PU_COLORS[u.type];
      const y = u.y + Math.sin(u.t * 6) * 1.5, q = g.size.item, left = AK.Pals.LIE - (u.lie || 0);
      if (left < 1) R.fade(clamp(left, 0, 1)); // залежалась на дне — тает
      R.color(c[0], c[1], c[2], 0.35 + 0.15 * Math.sin(u.t * 8), 1); R.soft(u.x, y, 34 * q);
      pill(u.type, u.x, y, q);
      if (u.inW) underWater(u.x, y, 80 * q, 1, () => R.poly(capsule(u.x, y, 9 * q, 9.5 * q, cap)));
      R.fade(1);
    }
  }

  function lasers(g, t) {
    for (const z of g.lasers) {
      AK.Rays.bolt(z.x, z.y - 2, 0, -1, t, { col: [1, 0.3, 0.26], l: 34, w: 4.6, seed: z.x });
    }
  }

  const heat = AK.Blast.heat; // цвет огня: искры взрыва — в цвет взрыва (p.hue)
  // Искра: яркая голова и сходящий на нет хвост. Огненная остывает от белого до красного.
  function spark(p, a, c) {
    if (p.hot) heat(p.hue, 1.5, 0.35 + 1.0 * a, 0.06 + 0.75 * a * a, Math.min(1, a * 1.6));
    else R.color(c[0] * 0.5 + 0.5, c[1] * 0.5 + 0.5, c[2] * 0.5 + 0.5, a, 1);
    const l = Math.hypot(p.vx, p.vy) || 1, q = p.size * 0.5, nx = (-p.vy / l) * q, ny = (p.vx / l) * q;
    const tx = p.x - p.vx * 0.03, ty = p.y - p.vy * 0.03;
    R.color2(c[0], c[1], c[2], 0, 1);
    R.quadG(p.x + nx, p.y + ny, p.x - nx, p.y - ny, tx - nx * 0.3, ty - ny * 0.3, tx + nx * 0.3, ty + ny * 0.3);
  }
  function particles(g) {
    for (const p of g.particles) {
      const a = p.life / p.max, c = p.col;
      if (p.type === 0) {
        spark(p, a, c);
      } else if (p.type === 4) { // уголёк: тлеет, вспыхивая
        const f = a * (0.65 + 0.35 * Math.sin(p.ph + p.life * 31));
        heat(p.hue, 1.5, 0.42 + 0.5 * a, 0.08 + 0.2 * a, f); R.disc(p.x, p.y, p.size * (0.6 + 0.4 * a));
        heat(p.hue, 1, 0.3, 0.06, 0.4 * f); R.soft(p.x, p.y, p.size * 4.5);
      } else if (p.type === 5) { // горящий кусок: пламя за ним шире и темнее
        const n = p.tr.length / 2;
        for (let i = 0; i < n; i++) {
          const f = a * (1 - i / 8);
          heat(p.hue, 1, 0.22 + 0.4 * f, 0.05 + 0.15 * f * f, 0.7 * f * f); R.soft(p.tr[i * 2], p.tr[i * 2 + 1], p.size * (1.7 + 0.35 * i));
        }
        heat(p.hue, 1.5, 0.6 + 0.6 * a, 0.2 + 0.4 * a, a); R.disc(p.x, p.y, p.size);
      } else if (p.type === 1) {
        R.color(c[0], c[1], c[2], 0.5 * a, 1);
        R.soft(p.x, p.y, p.size * (1.4 - 0.4 * a));
      } else if (p.type === 7) { // сбитая пластина брони
        const q = Math.min(1, a * 3), ux = Math.cos(p.a) * p.size / 2, uy = Math.sin(p.a) * p.size / 2, vx = -Math.sin(p.a) * 4.5, vy = Math.cos(p.a) * 4.5;
        const sh = 0.75 + 0.25 * Math.sin(p.a * 2); // поворачиваясь, ловит свет
        R.color(0.02, 0.03, 0.06, 0.85 * q); R.line(p.x - ux * 1.04, p.y - uy * 1.04, p.x + ux * 1.04, p.y + uy * 1.04, 11);
        R.color(c[0] * 1.15 * sh, c[1] * 1.15 * sh, c[2] * 1.15 * sh, q); R.color2(c[0] * 0.55 * sh, c[1] * 0.55 * sh, c[2] * 0.55 * sh, q);
        R.quadG(p.x - ux - vx, p.y - uy - vy, p.x + ux - vx, p.y + uy - vy, p.x + ux + vx, p.y + uy + vy, p.x - ux + vx, p.y - uy + vy);
      } else if (p.type === 6) { // капля воды
        R.color(c[0], c[1], c[2], 0.75 * Math.min(1, a * 2)); R.disc(p.x, p.y, p.size);
        R.color(1, 1, 1, 0.7 * Math.min(1, a * 2), 1); R.disc(p.x - p.size * 0.3, p.y - p.size * 0.3, p.size * 0.35);
      } else if (p.type === 3) { // каменная крошка
        const f = R.gi ? 1 : FLAT;
        R.lit(R.gi ? 1 : 0);
        R.color(c[0] * f, c[1] * f, c[2] * f, Math.min(1, a * 2));
        R.disc(p.x, p.y, p.size);
        R.lit(0);
      } else {
        R.lit(R.gi ? 1 : 0);
        R.color(c[0], c[1], c[2], 0.4 * a);
        R.soft(p.x, p.y, p.size * (1.7 - 0.7 * a));
        R.lit(0);
      }
    }
    for (const w of g.waves) {
      const k = w.t / w.max;
      // сам гребень почти прозрачен — его видно по тому, как он преломляет картину (R.end)
      if (k < 0.6) { R.color(w.cold ? 0.5 : 1, 0.8, w.cold ? 1 : 0.55, (0.6 - k) ** 2 * 0.9, 1); R.ring(w.x, w.y, w.r * crest(k), 0.05 + 0.07 * (1 - k)); }
      const kf = (w.f || 0) / w.max;
      if (kf < 0.3) { R.color(w.cold ? 0.55 : 1, 0.9, w.cold ? 1 : 0.7, (0.3 - kf) * (0.3 - kf) * 6, 1); R.soft(w.x, w.y, w.r * (1.1 - kf)); }
    }
  }

  // Радиус волны: вылетает из огня сразу и быстро, потом замедляется
  const crest = k => 0.2 + 0.85 * (1 - (1 - k) ** 3);
  // Насколько волна преломляет картину: сильнее всего вначале, к концу — никак
  const warpOf = w => { const k = w.t / w.max; return [w.x, w.y, crest(k) * w.r, 20 * (1 - k) * Math.min(1, k * 5)]; };

  // Что преломляет картину: волны, а запущенный заряд, наоборот, втягивает её в себя
  const warps = g => (g.puzzle?.echo ? AK.Echo.warps(g) : []).concat(g.waves.slice(R.gi ? -4 : -2).map(warpOf), g.explQ.filter(e => e.k).slice(0, 2).map(e => [e.x, e.y, 44, -5 * armOf(e) ** 2]));

  let shipAlarm = 0; // тревога на корабле (бой в рубке), плавно 0…1 — для фона (renderer.js)
  // ---------- Крушение: тревога над ракеткой ----------
  // Кирпич над ракеткой близко (g.mine.danger 0…1): над ней краснеет столб, и чем ближе, тем чаще он пульсирует
  function mineWarn(g, t) {
    const d = g.mine.danger;
    if (d <= 0) return;
    const p = g.paddle, pulse = 0.5 + 0.5 * Math.sin(t * (4 + 10 * d));
    const w = p.hw + p.r + 30;
    for (let i = 0; i < 7; i++) { const u = i / 6; R.color(1, 0.15, 0.2, 0.20 * d * (0.6 + 0.4 * pulse) * (1 - u) ** 0.8, 1); R.soft(p.x + 5 * Math.sin(t * 2 + i), p.y - p.r - 185 * u, w * (1.15 - 0.45 * u)); } // без ровных краёв
    R.color(1, 0.3, 0.3, 0.35 * d * pulse, 1); R.soft(p.x, p.y - p.r, w * 0.8);
  }

  // ---------- Рамка ----------
  // На весь экран телефона (R.deep): стенки — тонкое стекло, сквозь него видны небо и море; вниз они уходят под воду и
  // растворяются в ней. Счёт стоит прямо на небе; корабль и босс, выезжая сверху, проходят за тёмным стеклом.
  const glowEdge = ({ L, R: RX, T, H }, t, c, a) => { const { rim } = AK.Rays; rim(L - 1, T, L - 1, H, t, c, a); rim(RX + 1, T, RX + 1, H, t, c, a); rim(L - 1, T - 1, RX + 1, T - 1, t, c, a); };
  function glassFrame(g, c2, pulse, t) {
    const { W, H, HUD, WALL, L, R: RX, T } = g, up = R.top;
    const h = Math.min(120, (R.bottom - H) * 0.7), a = g.mine || g.boss ? 0.9 : 0.34;
    R.color(0.003, 0.008, 0.024, a); R.color2(0.003, 0.008, 0.024, g.mine || g.boss ? 0.8 : 0.12); R.rectV(0, up, W, HUD - up);
    R.lit(R.gi ? 0.8 : 0);
    R.color(0.05, 0.08, 0.14, 0.42);
    R.rect(0, HUD, W, WALL);
    for (const x of [0, RX]) {
      R.color(0.05, 0.08, 0.14, 0.42); R.rect(x, T, WALL, H - T);
      R.color2(0.05, 0.08, 0.14, 0); R.rectV(x, H, WALL, h);
      R.color(0.55, 0.72, 0.95, 0.30); R.rect(x ? W - 2.5 : 1.5, T, 1, H - T); // блик на внешнем ребре
      R.color2(0.55, 0.72, 0.95, 0); R.rectV(x ? W - 2.5 : 1.5, H, 1, h);
    }
    R.color(0.55, 0.72, 0.95, 0.30); R.rect(1.5, HUD, W - 3, 1);
    R.lit(0);
    glowEdge(g, t, c2, pulse); // в глубину кромка уходит, угасая
    AK.Rays.rim(L - 1, H, L - 1, H + h, t, c2, pulse, 1); AK.Rays.rim(RX + 1, H, RX + 1, H + h, t, c2, pulse, 1);
  }
  function frame(g, t) {
    const { W, H, HUD, WALL, L, R: RX, T } = g;
    const c2 = [0.12, 0.62, 1];
    const pulse = 0.65 + 0.25 * Math.sin(t * 2);
    if (R.deep) { glassFrame(g, c2, pulse, t); return; }
    R.color(0.012, 0.015, 0.03, 1); R.color2(0.035, 0.045, 0.08, 1); R.rectV(0, 0, W, HUD);
    // стенки освещаются тем, что рядом с ними
    R.lit(R.gi ? 1 : 0);
    R.color(0.1, 0.12, 0.18, 1);
    R.rect(0, HUD, WALL, H - HUD); R.rect(RX, HUD, WALL, H - HUD); R.rect(0, HUD, W, WALL);
    R.color(0.26, 0.3, 0.42, 1);
    R.rect(0, HUD, W, 2); R.rect(2, HUD, 2, H - HUD); R.rect(RX + 2, HUD, 2, H - HUD);
    R.lit(0);
    glowEdge(g, t, c2, pulse);
    // заклёпки рамки
    R.lit(R.gi ? 1 : 0);
    for (let y = HUD + 40; y < H; y += 80) {
      R.color(0.4, 0.45, 0.6, 1); R.disc(WALL / 2, y, 2.2); R.disc(RX + WALL / 2, y, 2.2);
    }
    R.lit(0);
    // опасная зона внизу
    R.color(1, 0.15, 0.3, 0, 1); R.color2(1, 0.15, 0.3, 0.1, 1); R.rectV(L, H - 36, RX - L, 36);
  }

  // Тряска: 60 раз за секунду игры — новое случайное направление, между ними — плавно. На обычной скорости это дрожь,
  // а в замедлении экран раскачивается.
  const jolt = { n: 0, x0: 0, y0: 0, x1: 0, y1: 0 };
  function shakeAt(t) {
    const n = Math.floor(t * 60), f = t * 60 - n, r = () => Math.random() * 2 - 1;
    if (n !== jolt.n) {
      if (n === jolt.n + 1) { jolt.x0 = jolt.x1; jolt.y0 = jolt.y1; } else { jolt.x0 = r(); jolt.y0 = r(); }
      jolt.x1 = r(); jolt.y1 = r(); jolt.n = n;
    }
    return [jolt.x0 + (jolt.x1 - jolt.x0) * f, jolt.y0 + (jolt.y1 - jolt.y0) * f];
  }

  AK.Draw = {
    shard, pill,
    // самородок вне кирпича и поля: у медузы, в тарелке (crew.js). o хранит форму радиуса r
    gold(o, x, y, a, s, t, glow = 0.7, r = 7) {
      if (!o.shape) o.shape = nugget(r, 0.7);
      goldShape(o.shape, x, y, Math.cos(a), Math.sin(a), s, 1, t, false, false, GOLD, glow);
      R.lit(0);
    },
    frame(t) {
      const g = AK.G;
      const [jx, jy] = shakeAt(t), amp = g.shake * (0.3 + 0.7 * g.pace); // в замедлении — слабее: иначе экран укачивает
      const sx = jx * amp, sy = jy * amp;
      AK.Show.update(g, t + g.lag); // лампы — под музыку, а она не замедляется
      // При входе в фокус фиксируем свет у мяча. Пока физика стоит, обновляем
      // карту раз в четыре кадра ради цветомузыки. У самого прицела полная частота.
      const aim = g.focus?.aim;
      R.gloss = R.shine && !!(g.sea || g.mine) && !g.boss; // обычные уровни и корабли
      const updateGI = R.beginGI(sx, sy, aim ? (aim.lit ? 4 : 1) : R.giEvery);
      if (aim && updateGI) aim.lit = true;
      const p = g.paddle, dt = clamp(t - prevT, 0, 0.05);
      lead = R.giLag * dt; prevT = t;
      padX = lead ? clamp(p.x + clamp(p.vx * lead, -24, 24), Math.min(p.x, g.L + p.hw + p.r), Math.max(p.x, g.R - p.hw - p.r)) : p.x;
      // темнота Удильщика: лампы и рассеянный свет слабеют, поле освещают его фонарь и мячи
      // В последнем море ночь: то же самое, пока там нет босса
      gloom = g.boss ? g.boss.dark : Math.max(AK.Events.gloom(g), g.sea?.night ? 0.85 * clamp((g.levelTime - 0.8) / 2.5, 0, 1) : 0);
      const night = Math.max(AK.Lamps.gloom(g), AK.GeodeTricks.gloom(g)), dark = Math.max(night, g.boss ? 0.62 * g.boss.dark : 0); // настоящая темнота дальних морей (lamps.js), чернила в «Жеоде» и та, что наводит Удильщик
      R.solo = R.gi ? (g.solo || 0) * (1 - night) : 0; // общий свет погашен, светят одни прожекторы
      R.dark = R.gi ? Math.max(dark, 0.84 * R.solo) : 0; // без расчёта света поле закрывает пелена
      gloom *= 1 - night;
      for (let i = 0; i < 3; i++) R.amb[i] = AMB[i] * (1 - 0.6 * gloom) * (1 - 0.85 * dark) * (1 - 0.25 * R.solo);
      const spots = R.gi ? AK.Lamps.lights(g, gloom) : [];
      if (R.gi && R.dark > 0.05) for (const b of g.balls) if (!b.grip?.hide) spots.push(torch(g, b, Math.max(dark, 0.3 * R.solo))); // мяч светит и на верх кирпичей
      if (updateGI) { giScene(g, t, spots); R.endGI(R.dark > 0 ? SKY.map(v => v * (1 - 0.8 * R.dark)) : SKY); }
      if (R.gi && R.gloss && R.dark <= 0.05) for (const b of g.balls) if (!b.grip?.hide) spots.push(torch(g, b, 0.45));
      const jet = R.gi && AK.PumpDraw.lamp(g);
      if (jet) spots.push(jet);
      R.topLights(spots);
      R.prep();
      if (g.geode) AK.GeodeDraw.prepare(g, t);
      R.splashPrepare();
      R.hall = g.disco ? AK.DiscoDraw.prepare(g, t) : null; // зал — вместо неба и рифа
      R.water(Wt.on ? Wt.frame() : null, hullInWater(g));
      if (g.mine) {
        const m = g.mine, [a, b] = AK.Mine.hulls(m);
        if (AK.Fleet.KINDS[m.name].live) R.fleshArt(); else if (!m.art) { m.art = true; R.fleshArt(true); } // картинки живого корабля: скачать заранее, к видеокарте — когда он пришёл
        shipAlarm += ((m.phase === 'boss' && g.boss && !g.boss.dying ? 1 : 0) - shipAlarm) * 0.05;
        R.ships({ scroll: m.scroll, a, b, bridge: AK.Mine.BRIDGE_H, n: m.ship, alarm: shipAlarm, hull: AK.Fleet.KINDS[m.name].hull, lamp: AK.Fleet.KINDS[m.name].lamp, live: AK.Fleet.KINDS[m.name].live });
      } else R.ships(null);
      R.begin(t, sx, sy, g.lv.c1, g.lv.c2);
      if (Wt.on) wetSpots();
      frameNo++;
      R.play(gridTape, due(gridTape, t, 0, g.lv) || !!(g.focus && g.focus.gridDirty), () => gravityGrid(g, t));
      if (g.mine && AK.Fleet.KINDS[g.mine.name].live) AK.FleshDraw.hull(g, t); // под лучами прожекторов
      AK.Lamps.beams(g, t, gloom);
      AK.Lamps.motes(g, t);
      if (!R.gi) shadows(g); // при глобальном освещении тени настоящие
      if (!R.gi && gloom > 0) { R.color(0, 0.01, 0.03, 0.62 * gloom); R.rect(g.L, g.T, g.R - g.L, g.H - g.T); }
      lureRings(g, t);
      rigging(g);
      if (g.sea?.night && gloom > 0) { R.color(0, 0.004, 0.014, 0.6 * gloom); R.rect(-200, -400, 1120, 2160); }
      AK.Seas.under(g, t);
      AK.Events.under(g, t);
      if (g.tower) AK.Tower.under(g, t);
      if (g.cav) AK.Cavalry.under(g, t);
      if (g.puzzle) AK.Puzzle.drawUnder(g, t);
      AK.Deep.draw(g, t, false);
      AK.Gear.under(g, t); AK.Ufo.under(t);
      R.play(weedTape, due(weedTape, t, 1, Wt.floor + Wt.on), () => AK.Seabed.draw(false));
      AK.Escort.under(g, t);
      AK.Lamps.draw(g, t);
      if (g.boss) { if (g.boss.fury > 0.02) furyGlow(g.boss, t); g.boss.under(t); }
      if (g.geode) AK.GeodeDraw.under(g, t); // глыба со всеми кусками и статуей
      else if (g.disco) AK.DiscoDraw.under(g, t);
      else if (g.mine) AK.FleetDraw.under(g, t);
      if (!g.geode && !g.disco) for (const k of layers(g.bricks)) if (k.alive) { const own = k.pz && AK.Puzzle.OWN[k.kind]; if (own) own(k, appear(g, k), t); else if (k.strain > 0) AK.PumpDraw.strain(g, k, t, brick); else brick(g, k, t); }
      R.meat(false);
      AK.PumpDraw.beads(t);
      AK.Lamps.rays(g, t, gloom);
      for (const e of g.explQ) if (e.k && !g.geode) armed(g, e, t);
      AK.Lamps.over(g, t);
      AK.Gear.over(g, t);
      if (g.geode) AK.GeodeDraw.over(g, t);
      if (g.disco) AK.DiscoDraw.over(g, t);
      if (g.mine) AK.FleetDraw.over(g, t);
      AK.Events.over(g, t);
      if (g.focus) AK.Focus.markers(g, t);
      R.splash(t); // вода, разбившаяся о кирпичи: обломки видно поверх неё
      AK.Blast.draw(g); // огонь и пыль — под осколками, мячом и ракеткой: их всегда должно быть видно
      debris(g, t); R.meat(false);
      AK.Escort.over(g, t);
      if (g.boss) g.boss.over(t);
      if (g.tower) AK.Tower.over(g, t);
      if (g.cav) AK.Cavalry.over(g, t);
      if (g.puzzle?.echo) AK.Echo.over(g, t);
      AK.Escort.top(g, t);
      AK.Ufo.draw(t);
      AK.PumpDraw.marks(g, t); AK.PumpDraw.back(g, t);
      AK.Shoal.draw(g, t);
      powerups(g, t);
      crumbs(g, t);
      g.fishes.forEach((f, i) => fishAt(f, i, t));
      feedPips(g);
      R.play(frontTape, due(frontTape, t, 0, Wt.floor + Wt.on), () => AK.Seabed.draw(true));
      AK.Deep.draw(g, t, true);
      AK.Pals.draw(g, t);
      magnetFx(g, t);
      if (g.cav) AK.Cavalry.boat(g, t); else { paddle(g, t); AK.PumpDraw.front(g, t); }
      if (Wt.on) paddleWater(g);
      if (g.cav) AK.Cavalry.top(g, t);
      if (g.disco) AK.GuestsDraw.top(g, t);
      if (g.mine) AK.FleetDraw.top(g, t);
      shots(g, t);
      lasers(g, t);
      particles(g);
      popups(g);
      balls(g, t);
      if (g.mine) AK.FleshDraw.film(g);
      AK.Pals.drawBubbles(g, t);
      AK.End.draw(g);
      if (g.boss && g.boss.top) g.boss.top(t); // чернила Наутилуса — поверх всего
      if (Wt.on) droplets();
      if (g.focus) AK.Focus.sight(g, t); else AK.Sticky.sight(g, t);
      if (g.mine) mineWarn(g, t);
      frame(g, t);
      if (!R.deep) AK.Lamps.rim(g);
      R.end(g.aberr, g.flash, [1, 0.92, 0.85], warps(g), AK.Ufo.rift(g) || g.boss?.rift?.(g) || AK.DiscoDraw.rift(g, t));
    },
  };
})(window.AK);
