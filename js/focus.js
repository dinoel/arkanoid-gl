'use strict';
// Прицел головоломок. В полёте физика стоит, на подаче моторы могут идти замедленно.
// До первого отскока мяч идёт по лучу без разброса, вращения и притяжения кладки. Зеркала и порталы (кроме
// воронок) отскоком не считаются: луч идёт сквозь них дальше, пока не встретит что-то другое. Так же и бамперы. В струе
// вентилятора луч гнётся, а ядро из пушки (gear.js) прошибает несколько кирпичей подряд.
(function (AK) {
  const { clamp } = AK.U;
  const UP = -Math.PI / 2;
  const ICE = [0.24, 0.96, 1], GOLD = [1, 0.72, 0.18], ROSE = [1, 0.28, 0.52];

  const GALE = 700; // столько шагов подряд луч считается в ветре: дольше мяч в нём не кружит
  const LEGS = 8; // столько отражений и порталов подряд; дальше мяч летит как обычный — между зеркалами он не заперт

  function create(G) {
    const of = kind => G.bricks.filter(k => k.kind === kind);
    const hearts = of('heart'), motors = G.bricks.filter(k => k.motion && k.pz?.mt != null);
    const center = { x: 0, y: 0 };
    for (const k of hearts) { center.x += k.x / hearts.length; center.y += k.y / hearts.length; }
    return {
      ...G.lv.puzzle.focus, motors, keys: of('key'), hearts, door: of('door')[0],
      doors: of('door').filter(k => k.local[2] > k.local[5]), // лежачие: пролетев такую вверх, мяч попадает в новый зал
      gate: of('door').find(k => k.pz.needs),
      lamp: of('switch').find(k => k.pz.once), gem: of('crystal').find(k => k.pz?.star),
      inlet: G.puzzle.portals.find(p => p.pull), lantern: G.puzzle.portals.find(p => !p.pull) || center,
      ready: true, aim: null, slow: 0, clean: true, strokes: 0, shots: 0, result: null,
    };
  }

  // Что делать сейчас: этап и сколько в нём сделано
  function objective(G) {
    const f = G.focus, code = G.puzzle.code;
    if (G.cav) return 'wave';
    if (G.tower) return 'floor';
    if (G.geode) return 'geode';
    if (G.disco) return 'disco';
    if (code && !code.done) return code.order ? 'bells' : 'stars';
    if (f.keys.length && !G.puzzle.flip.a) return 'keys';
    if (f.lamp && !G.puzzle.flip[f.lamp.pz.fires]) return 'switch';
    if (f.gate && !AK.Puzzle.doorOpen(G, f.gate)) return 'lamps';
    return 'hearts';
  }
  function progress(G, stage) {
    const f = G.focus, code = G.puzzle.code;
    if (stage === 'wave') return AK.Cavalry.stage(G);
    if (stage === 'floor') return Math.min(G.tower.n + 1, G.tower.floors.length) + '/' + G.tower.floors.length;
    if (stage === 'geode') return Math.round(100 * AK.Geode.done(G)) + '%';
    if (stage === 'disco') return Math.round(100 * AK.Disco.done(G)) + '%';
    if (stage === 'switch') return '↗';
    if (stage === 'bells' || stage === 'stars') return code.step + '/' + (code.goal || code.lamps.length);
    if (stage === 'lamps') return [...f.gate.pz.needs].filter(g => AK.Puzzle.flipped(G, g)).length + '/' + f.gate.pz.needs.length;
    return f[stage].reduce((n, k) => n + !k.alive, 0) + '/' + f[stage].length;
  }

  function charge(G, source) {
    const f = G.focus;
    if (f.result) return;
    f.ready = true;
    if (source.kind === 'key' || source.kind === 'heart') AK.A.chime?.(source.x / 450 - 0.8);
    if (source === f.gem) AK.UI.banner(AK.T(G.geode ? '★ PEARL' : '★ CRYSTAL'), AK.T('Finish the level to keep the star'), 1.8);
  }

  // Короткое замедление даёт время поймать момент поворота в тесном проходе.
  function enter(G, source) {
    if (G.focus.result) return;
    charge(G, source);
    G.focus.slow = 0.95;
  }
  function checkDoors(G, b, y0) {
    const f = G.focus;
    if (f.lamp && G.puzzle.flip[f.lamp.pz.fires]) return;
    for (const k of f.doors) {
      const top = k.y + k.local[1] - b.r;
      if (k.ghost && y0 >= top && b.y < top && Math.abs(b.x - k.x) < -k.local[0]) enter(G, k);
    }
  }
  // Мяч отразился в зеркале или прошёл портал
  function leg(b) {
    if (b.precise && ++b.legs >= LEGS) b.precise = false;
  }

  const loaded = (G, b) => !!b.grip && G.gears.some(g => g.ball === b); // ждёт выстрела в пушке
  function begin(G, control) {
    const f = G.focus;
    if (!f?.ready || f.aim || G.demo || G.paused || AK.Tower.busy(G) || (G.state !== 'serve' && G.state !== 'play')) return false;
    // Из нескольких мячей — тот, что ждёт в пушке, а нет такого — самый высокий: он уже забрался в башню.
    let b = G.balls.find(q => loaded(G, q));
    if (!b) for (const ball of G.balls) {
      if (ball.grip) continue; // в пасти мурены, у малька (geode-tricks.js)
      if (ball.y < G.paddle.y && (!b || ball.y < b.y)) b = ball;
    }
    if (!b) return false;
    f.aim = { b, control, angle: b.stuck ? UP : Math.atan2(b.vy, b.vx) };
    G.input.held = G.input.fire = false;
    G.shake = G.aberr = G.flash = 0; // после взрыва прицел должен стоять на месте
    G.magnet = 0;
    AK.A.magnet(0, 0);
    return true;
  }
  function steer(aim, angle) {
    aim.angle = aim.b.stuck ? clamp(angle, UP - 1.24, UP + 1.24) : angle;
  }
  function point(aim, x, y) {
    const dx = x - aim.b.x, dy = y - aim.b.y;
    if (Math.hypot(dx, dy) < 6) return;
    steer(aim, Math.atan2(aim.b.stuck ? Math.min(-24, dy) : dy, dx));
  }
  function release(G) {
    const f = G.focus, aim = f?.aim;
    if (!aim || G.paused) return;
    const { b, angle } = aim, speed = G.targetSpeed();
    f.aim = null;
    f.slow = 0;
    f.ready = b.stuck; // подача бесплатна
    if (b.stuck) f.strokes++;
    f.shots++;
    const shell = !!b.grip;
    if (shell) AK.Gear.launch(G, b, angle);
    else {
    b.vx = speed * Math.cos(angle); b.vy = speed * Math.sin(angle);
    }
    b.w = 0; b.stuck = false; b.precise = true; b.legs = 0; b.head = null;
    b.trail.length = 0;
    G.state = 'play';
    G.puzzle.idle = 0;
    if (!shell) AK.A.launch?.(b.x / 450 - 0.8);
  }

  // Кристалл: взят ли. В башне их по одному на этаж — нужны все; count — сколько уже
  function gem(G) {
    if (!G.tower) return { got: G.cav ? G.cav.shell.got : G.geode ? AK.Geode.gem(G) : G.disco ? AK.Disco.gem(G) : !G.focus.gem.alive, count: '' };
    const [n, all] = AK.Tower.gemsOf(G);
    return { got: n === all, count: ' ' + n + '/' + all };
  }

  function finish(G) {
    const f = G.focus, got = gem(G).got;
    const stars = 1 + Number(f.clean) + Number(got);
    const extra = (stars - 1) * 750;
    f.result = { id: f.id, stars, strokes: f.strokes, gem: got, clean: f.clean, shots: f.shots, par: G.puzzle.par };
    f.slow = 0;
    return extra;
  }

  // Отсекаем всё, кроме участка луча на орбите или в полосе хода заслонки.
  // На нём проверяем будущую позу в те же моменты, что и при реальном полёте.
  // o — начало луча, как если бы он весь был прямым: точка луча на расстоянии s от броска — o + s·(dx, dy);
  // сам этот отрезок идёт от from до d.
  const pose = {}, blade = new Float32Array(8), o = { x: 0, y: 0 };
  function intercept(G, k, r, dx, dy, from, d, step, substeps, dt) {
    const m = k.motion, pad = k.rad + r;
    let start = from, end = d, mid, across;
    if (m.type === 'orbit') {
      const x = m.cx - o.x, y = m.cy - o.y;
      mid = x * dx + y * dy;
      across = (x * dy - y * dx) ** 2;
      const span2 = (m.r + pad) ** 2 - across;
      if (span2 < 0) return d;
      const span = Math.sqrt(span2);
      start = Math.max(start, mid - span);
      end = Math.min(end, mid + span);
    } else if (m.type === 'slide') {
      const h = -k.local[1] + r, y = k.by - o.y;
      if (Math.abs(dy) < 1e-8) {
        if (Math.abs(y) > h) return d;
      } else {
        start = Math.max(start, y / dy - h / Math.abs(dy));
        end = Math.min(end, y / dy + h / Math.abs(dy));
      }
    }
    // Остальные (поезд, колокол) бывают где угодно: пока деталь далеко, шагаем сразу на столько, сколько мяч и она
    // заведомо не сойдутся
    const reach = m.type === 'shift' ? 1 + m.v * dt / step : m.type === 'track' ? 1 + Math.abs(m.v) * (k.pz.clock ? 2.3 : 1) * dt / step
      : m.type === 'glide' ? 1 + 1.5 * (Math.abs(m.x1 - m.x0) + Math.abs(m.y1 - m.y0) + Math.abs(m.a1 - m.a0) * 260) / m.dur * dt / step
      : m.type === 'swing' ? 1 + Math.abs(m.l * m.a * m.f) * dt / step : 0; // зеркальная раздача качается в другую сторону: a < 0
    for (let i = Math.max(1, Math.ceil(start / step)); i * step <= end; i++) {
      const s = i * step;
      if (m.type === 'orbit' && m.r > pad && (s - mid) ** 2 + across < (m.r - pad) ** 2) continue;
      const time = k.pz.mt + AK.Shove.ahead(G, k, Math.ceil(i / substeps) * dt);
      AK.P.pose(m, k.bx, k.by, k.bang, time, pose);
      const x = o.x + s * dx, y = o.y + s * dy, far2 = (x - pose.x) ** 2 + (y - pose.y) ** 2;
      if (far2 > pad * pad) {
        if (reach) i += Math.max(0, Math.floor((Math.sqrt(far2) - pad) / (step * reach * 1.1)) - substeps);
        continue;
      }
      AK.P.transform(k.local, pose.x, pose.y, pose.ang, blade);
      if (AK.P.circleVsPoly(x, y, r, blade, k.orient)) return s;
    }
    return d;
  }

  // Луч до первого отскока. Для каждой грани проверяем отрезок, сдвинутый на радиус
  // мяча, и дугу у вершины.
  function circle(x, y, dx, dy, r) {
    const along = x * dx + y * dy, across = x * dy - y * dx;
    if (along <= 0 || Math.abs(across) > r) return Infinity;
    return Math.max(0, along - Math.sqrt(r * r - across * across));
  }
  // Если сейчас путь закрыт, но к прилёту мяча освободится, покажем, куда
  // уйдут мешающие детали. У каждой своё время встречи с лучом.
  const speedOf = (G, b) => G.targetSpeed() * (b?.grip ? AK.Gear.SHOT_V : 1);
  function openings(G, a, bx, by, r, dx, dy, from, d, target) {
    a.gaps ||= [];
    for (const k of G.focus.motors) {
      if (!k.alive || k === target || !AK.Puzzle.running(G, k) || settled(k)) continue;
      const x = k.x - bx, y = k.y - by;
      const s = k.motion.type === 'slide' && Math.abs(dy) > 0.01 ? y / dy : dx * x + dy * y;
      if (s <= 0 || from + s >= d || Math.abs(dy * x - dx * y) > k.rad + r) continue;
      if (!AK.P.circleVsPoly(bx + s * dx, by + s * dy, r, k.world, k.orient)) continue;
      const time = k.pz.mt + AK.Shove.ahead(G, k, (from + s) / speedOf(G, a.b));
      AK.P.pose(k.motion, k.bx, k.by, k.bang, time, pose);
      const out = a.gaps[a.count++] ||= new Float32Array(8);
      AK.P.transform(k.local, pose.x, pose.y, pose.ang, out);
    }
  }
  // Кирпич заводного босса движется, как хочет босс; где он будет через t с, знает репетиция (mini.js). Мяч и кирпич
  // сближаются, пока не встретятся; возвращает длину луча до встречи, а сам кирпич в этот миг — в ghost
  const ghost = { x: 0, y: 0, v: null, circle: 0, orient: 1 };
  function meet(k, x, y, dx, dy, r, from, d, speed) {
    const near = (k.far || k.rad) + r + 2;
    const gap = s => { k.mini.spot(k, (from + s) / speed, ghost); return Math.hypot(ghost.x - x - s * dx, ghost.y - y - s * dy) - near; };
    const touch = s => {
      if (gap(s) > 0) return false;
      k.mini.shape(k, ghost);
      return !!(k.circle ? AK.P.circleVsCircle(x + s * dx, y + s * dy, r, ghost.x, ghost.y, k.circle) : AK.P.circleVsPoly(x + s * dx, y + s * dy, r, ghost.v, ghost.orient));
    };
    for (let s = 0, was = 0; from + s < d;) {
      const g = gap(s);
      if (g <= 0 && touch(s)) {
        let lo = was, hi = s;
        for (let i = 0; i < 5 && hi - lo > 0.3; i++) { const mid = (lo + hi) / 2; if (touch(mid)) hi = mid; else lo = mid; }
        touch(hi);
        return from + hi;
      }
      was = s; s += Math.max(speed / 120, g * 0.4); // быстрее навстречу они не летят
    }
    return Infinity;
  }
  // Один прямой участок луча: из (x, y) по (dx, dy), от броска уже пройдено from. Что встретится и где — в seen.
  const seen = { d: 0, target: null, nx: 0, ny: 0 };
  const settled = k => (k.motion.type === 'glide' ? k.pz.mt >= k.motion.t0 + k.motion.dur : k.motion.type === 'shift') && (k.motion.type === 'glide' || k.vx === 0 && (k.pz.mt - k.motion.t0) * k.motion.v > Math.abs(k.motion.x1 - k.motion.x0)); // ряд сейфа доехал и стоит
  // limit — дальше не смотреть; gone — кирпичи, которые ядро уже прошибло (null — летит обычный мяч)
  function cast(G, x, y, r, dx, dy, from, step, substeps, last, skip, preview, limit, gone, fire) {
    let target = null;
    let d = from + Math.min(dx < 0 ? (G.L + r - x) / dx : dx > 0 ? (G.R - r - x) / dx : Infinity,
      dy < 0 ? (G.T + r - y) / dy : dy > 0 ? (G.paddle.y - y) / dy : Infinity);
    d = Math.min(d, from + limit);
    o.x = x - from * dx; o.y = y - from * dy;
    const sway = !!G.geode && AK.Geode.moving(G); // глыба качается: её куски ищет geode.js
    for (const k of G.bricks) {
      if (!k.alive || k.ghost || (sway && k.pz) || k === last || (k.kind === 'glass' && !(gone?.length < AK.Gear.SHOT)) || (fire && !G.isFixed(k)) || gone?.includes(k)) continue;
      if (k.kind === 'gate' && dx * k.pz.pass[0] + dy * k.pz.pass[1] > 0) continue;
      if (k.motion && k.pz?.mt != null && AK.Puzzle.running(G, k) && !settled(k)) {
        const hit = intercept(G, k, r, dx, dy, from, d, step, substeps, G.STEP);
        if (hit < d) {
          d = hit; target = k;
          if (preview) (preview.outline ||= new Float32Array(8)).set(blade);
        }
        continue;
      }
      if (k.mini) { // заводной: где он будет, когда долетит мяч
        const speed = step / (G.STEP / substeps), hit = meet(k, x, y, dx, dy, r, from, d, speed);
        if (hit < d) { d = hit; target = k; if (preview) preview.toy = { k, t: hit / speed }; }
        continue;
      }
      if (Math.abs((k.x - x) * dy - (k.y - y) * dx) > k.rad + r) continue;
      if (k.circle) {
        const c = from + circle(k.x - x, k.y - y, dx, dy, r + k.circle);
        if (c < d) { d = c; target = k; seen.nx = x + (c - from) * dx - k.x; seen.ny = y + (c - from) * dy - k.y; }
        continue;
      }
      const v = bent.size && bent.get(k)?.v || k.world, before = d;
      for (let i = 0; i < v.length; i += 2) {
        const j = (i + 2) % v.length;
        const ax = v[i] - x, ay = v[i + 1] - y;
        const ex = v[j] - v[i], ey = v[j + 1] - v[i + 1];
        const dot = dx * ey - dy * ex;
        const c = from + circle(ax, ay, dx, dy, r);
        if (c < d) { d = c; seen.nx = (c - from) * dx - ax; seen.ny = (c - from) * dy - ay; }
        if (dot >= 0) continue;
        const len = Math.hypot(ex, ey), t = (ax * ey - ay * ex + r * len) / dot;
        const u = (t * dx - ax) * ex + (t * dy - ay) * ey;
        if (t >= -0.01 && u >= 0 && u <= len * len && from + t < d) { d = from + t; seen.nx = ey; seen.ny = -ex; }
      }
      if (d < before) target = k;
    }
    for (const p of G.puzzle.portals) {
      if (skip === p || !AK.Puzzle.portalOn(G, p)) continue;
      const hit = from + circle(p.x - x, p.y - y, dx, dy, p.r * (p.pull ? 0.95 : 0.8));
      if (hit < d) { d = hit; target = p; }
    }
    seen.d = Math.max(from, d); seen.target = target;
  }
  // Весь путь до первого настоящего отскока; возвращает его длину. Прямые участки — в preview.path: x0, y0, x1, y1;
  // точки, где луч повернул, — в preview.joints; что по пути прошибёт ядро — в preview.holes.
  const tip = { x: 0, y: 0, vx: 0, vy: 0 };
  // Зеркала, которые этот же бросок уже повернул (shove.js): сколько раз и как они теперь стоят
  const bent = new Map();
  function bend(k) {
    const q = bent.get(k) || { n: 0, v: new Float32Array(8) };
    AK.P.transform(k.local, k.x, k.y, AK.Shove.lean(k, ++q.n), q.v);
    bent.set(k, q);
  }
  function trace(G, b, angle, preview) {
    const gun = b.grip ? G.gears.find(g => g.ball === b) : null, speed = G.targetSpeed() * (gun ? AK.Gear.SHOT_V : 1);
    const stride = speed * G.STEP, substeps = Math.max(1, Math.ceil(stride / (b.r * 0.45))), step = stride / substeps;
    const path = preview ? preview.path ||= [] : null, fire = G.lit(b), gone = gun ? [] : null;
    if (bent.size) bent.clear();
    let x = b.x, y = b.y, dx = Math.cos(angle), dy = Math.sin(angle), from = 0, last = null, skip = b.skip, legs = 0, blown = 0, volt = b.volt || 0, bumped = b.bumped;
    if (gun) { x = gun.x + dx * AK.Gear.MUZZLE * gun.q; y = gun.y + dy * AK.Gear.MUZZLE * gun.q; }
    const wind = !gun && AK.Fan.any(G), odd = !gun && !!G.geode && AK.GeodeTricks.bends(G), pit = !gun && !!G.disco && AK.Disco.bends(G), windy = wind || odd || pit; // odd — путь гнут руда или водопад в глыбе, pit — дыра в зеркальном шаре
    if (preview) { path.length = 0; preview.count = 0; preview.toy = null; (preview.joints ||= []).length = 0; if (preview.flips) preview.flips.length = 0; preview.holes = gone; }
    for (;;) {
      // в ветре — шаг за шагом, как полетит мяч; до ветра — одним прямым участком
      let limit = Infinity;
      if (windy) {
        tip.x = x; tip.y = y; tip.vx = dx * speed; tip.vy = dy * speed;
        const w = wind && AK.Fan.turn(G, tip, G.STEP / substeps), u = odd ? AK.GeodeTricks.turn(G, tip, G.STEP / substeps) : pit && AK.Disco.turn(G, tip, G.STEP / substeps, from / speed);
        if (blown < GALE && (w || u)) { dx = tip.vx / speed; dy = tip.vy / speed; limit = step; blown++; } else limit = Math.min(wind ? AK.Fan.reach(G, x, y, dx, dy, step) : Infinity, odd ? AK.GeodeTricks.reach(G, x, y, dx, dy, step) : pit ? AK.Disco.reach(G, x, y, dx, dy, step) : Infinity);
      }
      cast(G, x, y, b.r, dx, dy, from, step, substeps, last, skip, preview, limit, gone, fire);
      if (G.geode) {
        if (AK.Geode.moving(G)) { const q = AK.Geode.meet(G, x, y, b.r, dx, dy, from, seen.d, speed); if (q) { seen.d = AK.Geode.met; seen.target = q; } }
        if (G.geode.falls.length) { // падающая глыба: где она будет, когда долетит мяч
          const f = AK.Geode.aim(G, x, y, b.r, dx, dy, from, seen.d, speed);
          if (f) { seen.d = AK.Geode.met; seen.target = { kind: 'boulder', x: 0, y: 0, rad: 0, body: f }; }
        }
        const e = from + AK.GeodeTricks.meet(G, x, y, b.r, dx, dy);
        if (e < seen.d) { seen.d = e; seen.target = { kind: 'eel', x: 0, y: 0, rad: 0 }; }
      }
      if (G.disco) { const q = AK.Disco.meet(G, x, y, b.r, dx, dy, from, seen.d, speed); if (q) { seen.d = AK.Disco.met; seen.target = q; } }
      const { d, target: k } = seen, ex = x + (d - from) * dx, ey = y + (d - from) * dy;
      if (path) path.push(x, y, ex, ey);
      if (preview && G.focus.timed && limit !== step) openings(G, preview, x, y, b.r, dx, dy, from, d, k);
      if (!k && d >= from + limit - 1e-6) { from = d; x = ex; y = ey; last = null; if (skip && Math.hypot(x - skip.x, y - skip.y) > skip.r + b.r) skip = null; continue; }
      if (gone && k && k.pair == null && !G.isFixed(k) && gone.length < AK.Gear.SHOT) { gone.push(k); from = d; x = ex; y = ey; continue; }
      const other = k?.pair != null && !k.pull && !k.dark ? G.puzzle.portals.find(q => q !== k && q.pair === k.pair) : null;
      const bump = k?.kind === 'bumper';
      if ((k?.kind === 'mirror' || bump || (other && AK.Puzzle.portalOn(G, other))) && ++legs < LEGS) {
        from = d; x = ex; y = ey;
        if (preview) preview.joints.push(x, y);
        if (other) { x += other.x - k.x; y += other.y - k.y; last = null; skip = other; if (preview) preview.joints.push(x, y); continue; }
        const n = 2 * (dx * seen.nx + dy * seen.ny) / (seen.nx ** 2 + seen.ny ** 2);
        dx -= n * seen.nx; dy -= n * seen.ny;
        if (bump) { if (!volt || bumped !== k) volt = Math.min(AK.Bumper.CHARGE, volt + 1); bumped = k; }
        if (k.pz?.flip) { bend(k); if (preview) (preview.flips ||= []).push(k); }
        last = k; skip = null;
        continue;
      }
      if (preview) {
        preview.target = k; preview.volt = volt; preview.legs = legs;
        const push = preview.push = k && k.pair == null && k.alive ? AK.Shove.what(G, k, ex, ey, dx, dy) : null;
        preview.blade = k?.motion && k.pz && AK.Puzzle.running(G, k) && !settled(k) ? preview.outline : null;
        preview.clear = push ? !push.stuck : !!k && !k.tin && (k.pair != null || (G.isFixed(k) ? (k.kind === 'switch' && AK.Puzzle.wanted(G, k)) || (k.kind === 'gong' && AK.Echo.fresh(G, k)) || (k.kind === 'cannon' && !gun) || (k.kind === 'cannon' && k !== gun.k) : !(k.pz?.shield > volt)));
        preview.chain = k?.kind === 'explosive' ? AK.Puzzle.chain(G, k, d / speed) : null;
      }
      return d;
    }
  }

  function outline(r, v, color, alpha) {
    r.color(...color, 0.23 * alpha, 1); r.poly(v);
    r.color(...color, 0.92 * alpha, 1);
    for (let i = 0; i < 8; i += 2) r.line(v[i], v[i + 1], v[(i + 2) % 8], v[(i + 3) % 8], 1.5);
  }

  function sight(G, t) {
    const r = AK.R, f = G.focus;
    if (!f.ready || f.result) return;
    const a = f.aim;
    r.lit(0);
    if (!a) {
      const gun = G.balls.find(b => loaded(G, b));
      for (const b of G.balls) {
        if (b.grip?.hide || (gun && b !== gun)) continue; // кольцо — на том, которым целимся
        r.color(...ICE, 0.55 + 0.2 * Math.sin(t * 5), 1);
        r.ring(b.x, b.y, b.r + 6 + Math.sin(t * 5), 0.09);
      }
      return;
    }
    const { b, angle, path = a.path = [] } = a;
    if (a.traced !== angle || (G.geode && (G.geode.falls.length || AK.Geode.moving(G) || AK.GeodeTricks.lively(G))) || (G.disco && AK.Disco.lively(G))) { a.traced = angle; a.distance = trace(G, b, angle, a); }
    const gun = b.grip && G.gears.find(g => g.ball === b);
    if (gun) gun.a = angle;
    const x = path[path.length - 2], y = path[path.length - 1];
    const color = a.clear ? ICE : GOLD, reach = Math.min(AK.Tower.reach(G), AK.Echo.reach(G, a.target)), blind = a.distance > reach; // в темноте луч виден недалеко
    if (a.toy && !blind) { // заводной: где он будет, когда мяч долетит
      const { k: hit, t: when } = a.toy, m = hit.mini;
      for (const k of m.parts) {
        if (!k.alive || k.ghost) continue;
        m.spot(k, when, ghost); m.shape(k, ghost);
        const { x, y } = ghost;
        r.color(...color, k === hit ? 0.75 : 0.26 * Math.min(1, Math.hypot(x - k.x, y - k.y) / 24), 1); // кто почти не сдвинется, тот и без тени на месте
        if (k.circle) r.disc(x, y, k.circle * 1.1); else r.fan(ghost.v, x, y);
        if (k === hit) { r.color(...color, 0.35, 1); r.soft(x, y, k.rad * 2.2); }
      }
    }
    if (!blind) for (let i = 0; i < a.count; i++) outline(r, a.gaps[i], ICE, 0.53);
    if (a.blade && !blind) outline(r, a.blade, color, 1);
    if (a.chain) blast(r, a.chain, t);
    if (!gun) {
      r.color(...ICE, 0.28, 1); r.soft(b.x, b.y, 52);
      r.color(...ICE, 0.9, 1); r.ring(b.x, b.y, 19, 0.07);
    }
    ray(a, t, a.clear, reach, blind);
    if (!blind) AK.Shove.draw.sight(G, a, t);
  }
  // Сам луч: пунктир бежит от мяча к удару, в местах поворота огоньки, в конце перекрестье: голубое — туда и надо.
  // reach — докуда луч виден в темноте, blind — удар дальше; far — после стольких px луч бледнее (липкая ракетка, sticky.js)
  function ray(a, t, clear, reach = Infinity, blind = false) {
    const r = AK.R, { path, joints, holes, far = Infinity } = a, x = path[path.length - 2], y = path[path.length - 1], color = clear ? ICE : GOLD;
    r.lit(0);
    let s = 23 + t * 54 % 17;
    for (let i = 0, from = 0; i < path.length; i += 4) {
      const x0 = path[i], y0 = path[i + 1], x1 = path[i + 2], y1 = path[i + 3], len = Math.hypot(x1 - x0, y1 - y0) || 1, dim = from >= far - 1e-6 ? 0.55 : 1;
      const end = Math.min(reach, from + len - (i + 4 < path.length ? 0 : 9)), u = Math.min(1, (reach - from) / len);
      if (u <= 0) break;
      r.color(...ICE, (blind ? 0.2 : 0.38) * dim, 1); r.line(x0, y0, x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, 1.4);
      for (; s < end; s += 17) {
        r.color(0.7, 1, 1, (blind ? 0.9 * (1 - s / reach) : 0.9) * dim, 1); r.disc(x0 + (s - from) * (x1 - x0) / len, y0 + (s - from) * (y1 - y0) / len, 2.2);
      }
      from += len;
    }
    for (let i = 0; i < joints.length; i += 2) { r.color(0.8, 1, 1, 0.75, 1); r.soft(joints[i], joints[i + 1], 13); }
    if (holes) for (const k of holes) { r.color(1, 0.8, 0.35, 0.8, 1); for (let i = 0, w = k.world; i < k.n; i++) { const j = (i + 1) % k.n; r.line(w[i * 2], w[i * 2 + 1], w[j * 2], w[j * 2 + 1], 2.2); } }
    if (blind) return;
    r.color(0, 0.06, 0.12, 0.84); r.disc(x, y, 10);
    r.color(...color, 1, 1); r.ring(x, y, 9, 0.23); r.disc(x, y, 2.3);
    for (const side of [-1, 1]) {
      r.line(x + side * 6, y, x + side * 14, y, 1.6);
      r.line(x, y + side * 6, x, y + side * 14, 1.6);
    }
  }
  // Как пройдёт огонь: от заряда к заряду; сердце или кристалл в конце — кольцом
  function blast(r, chain, t) {
    for (const c of chain) {
      const end = c.k.kind === 'heart' || c.k.pz?.star;
      if (c.k.kind !== 'explosive' && !end) continue;
      r.color(1, 0.5, 0.12, 0.8, 1); r.line(c.x0, c.y0, c.x, c.y, 2.6);
      r.color(...(end ? ROSE : GOLD), 1, 1);
      r.ring(c.x, c.y, end ? 24 + 3 * Math.sin(t * 8) : 13, end ? 0.13 : 0.16);
    }
  }

  // Уголки отмечают только текущую цель. У двери они остаются и после исчезновения створки.
  function markers(G, t) {
    const r = AK.R, f = G.focus;
    r.lit(0);
    if (f.result && G.tower) return;
    if (f.result) {
      if (G.puzzle.echo || G.geode || G.disco) return; // там светает само (echo.js, geode.js)
      const a = -G.clearT * 3.2, p = f.lantern;
      for (const s of [0, Math.PI]) {
        const u = a + s;
        r.color(1, 0.78, 0.35, 0.26, 1);
        r.tri(p.x, p.y, p.x + 820 * Math.cos(u - 0.12), p.y + 820 * Math.sin(u - 0.12),
          p.x + 820 * Math.cos(u + 0.12), p.y + 820 * Math.sin(u + 0.12));
      }
      r.color(1, 0.85, 0.45, 1, 1); r.soft(p.x, p.y, 105); r.disc(p.x, p.y, 16);
      return;
    }
    if (G.tower) { AK.Tower.markers(G, t); return; }
    const pulse = 0.5 + 0.5 * Math.sin(t * 4);
    function mark(k, c) {
      const w = -k.local[0] + 1 + pulse * 2, h = -k.local[1] + 1 + pulse * 2;
      r.color(...c, 0.65 + pulse * 0.35, 1);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        const x = k.x + w * sx, y = k.y + h * sy;
        r.line(x, y, x - 10 * sx, y, 2.4); r.line(x, y, x, y - 7 * sy, 2.4);
      }
    }
    function arrows(x, y, c) {
      for (let i = 0; i < 3; i++) {
        const u = (t * 0.8 + i / 3) % 1, top = y - 54 * u;
        r.color(...c, 0.6 * Math.sin(u * Math.PI), 1);
        r.line(x - 8, top + 6, x, top, 2.4); r.line(x, top, x + 8, top + 6, 2.4);
      }
    }
    const stage = objective(G);
    if (stage === 'keys') {
      for (const k of f.keys) if (k.alive) {
        mark(k, GOLD);
        if (f.inlet) arrows(k.x, f.door.y, GOLD);
      }
    } else if (stage === 'switch') {
      mark(f.door, ICE); mark(f.lamp, GOLD); arrows(f.door.x, f.door.y + 75, ICE);
    } else if (stage === 'lamps') {
      for (const k of G.bricks) if (k.pz?.hold && !G.puzzle.flip[k.pz.fires]) mark(k, GOLD);
    } else if (stage === 'hearts') {
      for (const k of f.hearts) if (k.alive) mark(k, ROSE);
      if (f.inlet) {
        r.color(1, 0.45, 1, 0.7 + 0.3 * pulse, 1); r.ring(f.inlet.x, f.inlet.y, f.inlet.r + 5 + pulse * 5, 0.06);
      } else if (f.door) mark(f.door, ICE);
    }
  }

  AK.Focus = { LEGS, create, objective, progress, gem, charge, enter, checkDoors, leg, loaded, begin, steer, point, release, finish, trace, ray, sight, markers };
})(window.AK);
