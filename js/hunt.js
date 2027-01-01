'use strict';
// Охота Глубинного удильщика (boss-sea.js). Он не просто плавает: бьёт по очереди тремя приёмами, и у каждого есть
// предупреждение, ответ и одно слабое место.
//   водоворот пасть закручивает воду, и всё внутри пенного кольца по спирали тянет к ней. Мяч он проглотит и выплюнет в
//             ракетку, бонус — съест. За кольцом мяч свободен. Слабое место: горящий мяч в пасть или два фонарика свиты;
//   бросок    фонарь гаснет, и он крадётся за ракеткой в темноте, а под ней сходятся светящиеся зубы. Замерли — значит,
//             он выбрал место: успей уйти. Попался — ракетка оглушена и надкушена; ушёл — он клацнет по воде и
//             повиснет над ней с фонарём перед самым мячом. Со второго акта бросков подряд больше. Слабое место — горящий
//             глаз, пока он крадётся;
//   стайка    мальки вылетают один за другим, и каждый плывёт туда, где ракетка сейчас. Слабое место — открытая пасть,
//             пока он целится.
// Больше начатое не срывает ничто, кроме хвоста золотой рыбки, рёва нового акта и начисто выбитой пасти. Разбитый фонарик (escort.js) ослабляет:
// бросок уходит мимо, водоворот тянет вполсилы, мальки разлетаются. Оглушение ждёт, пока он закончит (bs.stoic), а щит
// не лопнет, пока он не покажет все три приёма (bs.unshown).
// Плывёт он толчками хвоста, восьмёркой по всей верхней половине поля. Заводной удильщик «Часовой башни» (mini.js)
// живёт по-старому: там его путь — часть задачки.
// Сюда не входит то, что держит его скелет: челюсть, добыча во рту, рисунок тела. Они читают h.jaw, h.nose, h.out, h.pull.
(function (AK) {
  const { U, R } = AK;
  const { clamp, lerp, TAU } = U;
  const { rage, shotSpeed, aim, pan } = AK.BossKit;
  const ease = (dt, k) => 1 - Math.exp(-dt * k);
  // Бросок: крадётся (потом, между бросками подряд, — меньше), замер перед ним, сам бросок, увяз после промаха и после
  // удачи, с; на сколько рад опущена морда; полуширина укуса сверх ракетки и высота, с которой бросается, px
  const STALK = 1.35, AGAIN = 0.75, LOCK = 0.36, DASH = 0.27, STUCK = 1.3, FED = 0.55, NOSE = 1.15, BITE_W = 24, HIGH = 480;
  const EYE = 30, GULP = 46; // px: с такого расстояния мяч попадает в горящий глаз; в открытую пасть, пока он целится
  // Водоворот: раскручивается и тянет, с; радиус пенного кольца, px; как круто заворачивает мяч, рад/с; на сколько рад от
  // прямой дороги в пасть — чтобы мяч не падал в неё, а кружил
  const OPEN = 0.75, SUCK = 4, REACH = 285, TURN = 8.5, SWIRL = 1.17;
  const REEL = 1.8, LONG = 45; // с: оглушён, если приём сорвали; дольше щит его не ждёт
  const GAP = 0.13; // с между мальками
  const ORDER = [['suck', 'lunge', 'fry'], ['lunge', 'fry', 'suck'], ['suck', 'lunge', 'fry']]; // по актам
  const TEETH = [1, 0.5, 0.28], SEA = [0.55, 0.95, 1];
  const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'); // кого укачивает — тому воздух почти не гнётся
  const told = {};
  const tell = (bs, what, text) => { if (!told[what] && !AK.G.demo) { told[what] = true; bs.api.banner(...text()); } };
  const RIM = 65, X = new Float32Array(RIM), Y = new Float32Array(RIM), W = new Float32Array(RIM), A = new Float32Array(RIM);

  // q — тело (boss.js rig), maw — точка пасти на поле, S — px в единице босса, o.teeth() — сколько зубов цело, o.fed() — мяч
  // во рту, o.eye() — где глаз
  AK.Hunt = (bs, q, maw, S, o) => {
    const h = { kind: null, phase: '', t: 0, out: 0, pull: 0, jaw: null, nose: null, face: 0, tilt: 0, kick: 0, miss: 0, weak: 0, next: null }; // weak — сколько фонариков разбили за этот приём; next — заказать следующий приём (тесты)
    let phi = bs.p1, beat = 1, n = 0, act = 0, left = 0, spill = 0, next = 0;
    let x = null, y = 0, vx = 0, vy = 0, x0 = 0, y0 = 0, tx = 360, ty = 860, lock = false, offX = 0, offY = 0;
    let owed = 0, aside = 1, clock = 0; const shown = {}; // с оглушения, которое он ещё не отбыл; куда промахнётся; с начала боя; что уже показал
    bs.period = 2.4 - 0.2 * bs.tier; bs.chargeT = 0.8; bs.cool = 2.2; bs.diveIn = 99;

    // Где была бы пасть относительно середины тела, если смотреть в сторону f, опустив морду на a
    const reach = (f, a) => { const c = Math.cos(a), s = Math.sin(a); return [(80 * c - 14 * s) * f * S, (80 * s + 14 * c) * S]; };
    const rest = g => { bs.cool = bs.period * bs.pace * AK.Voyage.wrath(g || AK.G) * (rage(bs) ? 0.7 : 1) * AK.Flow.ease(g || AK.G, 0.8, 1.3) * bs.rng.range(0.85, 1.15); };
    const go = phase => { h.phase = phase; h.t = 0; };
    function start(kind, g) {
      h.kind = kind; h.miss = h.weak = 0;
      if (kind === 'lunge') {
        bs.hush = true; bs.diveLeft = 99; left = Math.min(3, 1 + (bs.wild || 0)); prowl(g);
        tell(bs, 'lunge', () => [AK.T('IT IS ABOUT TO POUNCE!'), AK.T('Dodge its teeth or hit the burning eye')]);
      } else if (kind === 'suck') {
        bs.hush = true; go('open');
        let b = null;
        for (const u of g.balls) if (!u.stuck && (!b || Math.hypot(u.x - x, u.y - y) < Math.hypot(b.x - x, b.y - y))) b = u;
        h.face = (b ? b.x : g.paddle.x) < x ? -1 : 1;
        bs.api.sfx('gust', pan(x), OPEN + SUCK);
        tell(bs, 'suck', () => [AK.T('A WHIRLPOOL!'), AK.T('Keep the ball outside or break two lamps')]);
      } else go('aim');
    }
    // Крадётся к новому месту броска
    function prowl(g) {
      go('stalk'); lock = false; h.weak = 0;
      const d = g.paddle.x - 360;
      h.face = Math.abs(d) < 50 ? h.face || 1 : Math.sign(d); // хвостом — к середине поля: у стены он туда не поместится
    }
    function finish(g) {
      if (h.kind === 'lunge') { bs.diving = false; bs.diveIn = 99; }
      h.kind = null; h.phase = ''; h.t = 0; h.miss = h.weak = 0; bs.hush = false; spill = 0; rest(g);
      if (owed > 0) { bs.daze = Math.max(bs.daze, owed); owed = 0; }
    }
    // Приём сорван: мяч попал в слабое место
    function foil(g, x, y, ...text) {
      shown[h.kind] = true; bs.charging = false; bs.charge = 0;
      owed = Math.max(owed, REEL); finish(g);
      bs.hurt = 1; bs.recoil = 1; bs.api.burst(x, y, [1, 0.75, 0.35], 1); bs.api.shake(8); bs.api.sfx('bossHurt', pan(x));
      for (const k of bs.parts) if (k.alive) k.flash = Math.max(k.flash, 0.4);
      bs.api.banner(...text);
    }
    // Фонарик свиты разбит посреди приёма: он ослабевает, а второй водоворот не переживёт. false — сейчас он не охотится
    h.lamp = (g, k) => {
      if (!h.kind || h.phase === 'stuck') return false;
      h.weak++; aside = g.paddle.x > 360 ? -1 : 1;
      if (h.kind === 'suck' && h.weak > 1) foil(g, k.x, k.y, AK.T('THE WHIRLPOOL IS GONE!'), AK.T('The attack is off: strike'));
      return true;
    };
    // Мяч b влетел в пасть. true — горел, и удильщик обжёгся: водоворота больше нет, а мяч отлетает, уже погасший
    h.burnt = (g, b) => {
      if (h.kind !== 'suck' || !g.lit(b)) return false;
      const v = bs.api.speed();
      b.heat = b.burn = 0; b.vx = 0.45 * h.face * v; b.vy = 0.89 * v; b.pass = { hand: maw, t: 0.5 };
      for (let i = 0; i < 6; i++) bs.api.puff(maw.x + bs.rng.range(-20, 20), maw.y + bs.rng.range(-20, 20), [0.8, 0.85, 0.9], bs.rng.range(16, 30), 0.7);
      foil(g, maw.x, maw.y, AK.T('IT GOT BURNED!'), AK.T('The attack is off: strike'));
      return true;
    };
    bs.stoic = s => { if (!h.kind || bs.dying || (h.phase === 'stuck' && left <= 1)) return false; owed = Math.max(owed, s); return true; };
    bs.unshown = () => !act && clock < LONG && o.mouth() && ORDER[0].some(k => !shown[k]);
    // Мяч ближе r к точке (x, y)
    const near = (g, x, y, r) => g.balls.find(b => !b.stuck && !b.bub && !b.grip && !b.dead && Math.hypot(b.x - x, b.y - y) < r + b.r);
    // Сорвать охоту: хвост рыбки, рёв нового акта. Не успел — попробует то же ещё раз
    h.scare = g => {
      if (!h.kind) return;
      if (h.phase === 'stalk' || h.phase === 'open' || h.phase === 'aim') h.next = h.kind;
      finish(g); bs.cool = clamp(bs.cool, 1, 1.6);
    };
    h.eats = () => (h.phase === 'dash' ? 62 : h.pull > 0.4 ? 40 : 0); // с какого расстояния, px, пасть хватает мяч; 0 — как обычно
    h.busy = () => h.kind === 'lunge';
    h.fire = () => { spill = 5 + (bs.wild || 0) + (rage(bs) ? 1 : 0); next = 0; go('spill'); };
    h.mark = () => (h.kind === 'lunge' && (h.phase === 'stalk' || h.phase === 'dash') ? { x: tx, y: ty, k: h.phase === 'dash' ? 1 : clamp(h.t / h.long, 0, 1), lock } : null);

    // Шаг: возвращает место середины тела. raw — время без оглушения: сорванный бросок не зависает над ракеткой
    h.step = (dt, raw, g) => {
      const p = g.paddle, play = bs.born && !bs.dying && g.state === 'play', wild = bs.wild || 0;
      if (wild !== act) { act = wild; owed = 0; h.scare(g); n = 0; h.next = null; }
      if (play) clock += dt;
      if (h.kind && !play) h.scare(g);
      if (h.kind === 'lunge' && !bs.diving) h.scare(g);
      if ((h.kind === 'lunge' || h.kind === 'suck') && !o.mouth()) finish(g); // ни зубов, ни челюсти
      if (play && !h.kind && !o.fed()) {
        if (bs.diving) start('lunge', g);
        else if (bs.charging) {
          const kind = h.next || ORDER[Math.min(2, wild)][n++ % 3];
          h.next = null;
          if (kind === 'fry' || !o.mouth()) start('fry', g);
          else { bs.charging = false; bs.charge = 0; bs.cool = 0.5; if (kind === 'lunge') bs.diveIn = 0; else start(kind, g); }
        }
      }
      if (o.fed() && !h.kind) bs.cool = Math.max(bs.cool, 0.9);
      h.t += dt;
      // толчок хвостом — и скользит по восьмёрке
      if ((beat -= dt) <= 0) { h.kick = 1; beat = bs.rng.range(1.5, 2.6) / (1 + 0.25 * wild); }
      h.kick *= Math.exp(-1.7 * dt);
      if (!h.kind || h.kind === 'fry') phi += dt * (0.18 + 1.05 * h.kick) * (1 + 0.18 * wild);
      const lx = 360 + 134 * Math.sin(phi), ly = 292 + 72 * Math.sin(2 * phi + 0.7);
      if (x === null) { x = lx; y = ly; }

      let to = null, K = 5, out = 0, pull = 0;
      h.jaw = h.nose = null;
      if (h.kind === 'lunge') {
        const first = left === 1 + Math.min(2, wild), long = h.long = (first ? STALK : AGAIN) * (rage(bs) ? 0.88 : 1);
        const [rx, ry] = reach(h.face, NOSE);
        ty = p.y - p.r - 20;
        if (h.phase === 'stalk') {
          out = 1; h.nose = lerp(0.3, NOSE, U.smooth(clamp(h.t / long, 0, 1))); h.jaw = 0.25 + 0.55 * clamp(h.t / long, 0, 1);
          if (h.t < long - LOCK) {
            const dim = h.weak ? aside * (p.hw + BITE_W + 70) : 0; // ослеплённый бьёт мимо
            tx += (clamp(p.x + clamp(p.vx * 0.1, -50, 50) + dim, 70, 650) - tx) * ease(dt, 9);
          } else if (!lock) { lock = true; bs.api.sfx('glint', pan(tx)); }
          to = [clamp(tx - rx, 142, 578), HIGH - 40 * (lock ? 1 : 0)]; K = 5.5;
          const e = o.eye(), b = h.t > 0.25 && near(g, e[0], e[1], EYE);
          if (b) foil(g, e[0], e[1], AK.T('RIGHT IN THE EYE!'), AK.T('The attack is off: strike'));
          else if (h.t >= long) { go('dash'); x0 = x; y0 = y; bs.api.sfx('whoosh', pan(x), true); }
        } else if (h.phase === 'dash') {
          out = 1; h.nose = NOSE; h.jaw = 1.05;
          const e = clamp(h.t / DASH, 0, 1) ** 1.7, nx = lerp(x0, clamp(tx - rx, 120, 600), e), ny = lerp(y0, ty - ry, e);
          vx = (nx - x) / dt; vy = (ny - y) / dt; x = nx; y = ny;
          if (bs.rng() < dt * 90) bs.api.puff(x + bs.rng.range(-50, 50), y + bs.rng.range(-80, 40), [0.4, 0.75, 0.85], bs.rng.range(8, 20), 0.4);
          sweep(g);
          if (h.t >= DASH) snap(g);
        } else { // увяз: висит над водой, мотает головой, фонарь качается перед мячом
          const long2 = h.miss ? STUCK * (1 - 0.15 * wild) : FED;
          h.nose = 0.62 + 0.1 * Math.sin(h.t * 19) * Math.exp(-h.t * 2) * h.miss; h.jaw = h.t < 0.35 ? 0.02 : 0.22 + 0.1 * Math.sin(h.t * 9);
          to = [clamp(tx - rx, 150, 570), ty - ry - 96]; K = 8;
          if (h.t >= long2) { if (--left > 0 && !o.fed() && o.mouth()) prowl(g); else finish(g); }
        }
      } else if (h.kind === 'suck') {
        const u = h.phase === 'open' ? 0 : 1;
        h.nose = 0.42; h.jaw = 0.55 + 0.4 * clamp(h.t / OPEN + u, 0, 1) + 0.05 * Math.sin(h.t * 23);
        to = [360 + 20 * h.face, 316 + 8 * Math.sin(h.t * 2.4)]; K = 3; // за хвостом остаётся дорога мимо кольца
        pull = (u ? 1 : 0.35 * U.smooth(clamp(h.t / OPEN, 0, 1))) * (h.weak ? 0.5 : 1);
        if (u && h.t > 1.5) shown.suck = true;
        if (h.phase === 'open') { if (h.t >= OPEN) go('pull'); } else if (o.fed()) { shown.suck = true; finish(g); } else if (h.t >= SUCK) { fan(g); finish(g); }
      } else if (h.kind === 'fry') {
        h.jaw = h.phase === 'spill' ? 0.62 + 0.2 * Math.sin(h.t * 48) : 0.2 + 0.6 * bs.charge; h.nose = 0.2 + 0.2 * bs.charge;
        if (h.phase === 'spill' && (next -= dt) <= 0) {
          next = GAP; spill--; shown.fry = true;
          shootFry(g, (h.weak ? bs.rng.range(0.5, 1.1) : 0.16) * (spill % 2 ? 1 : -1), 205 + 12 * wild);
          bs.api.sfx('bossShot', 'fry', pan(maw.x));
          if (spill <= 0) finish(g);
        } else if (h.phase === 'aim') {
          if (bs.charge > 0.2 && near(g, maw.x, maw.y, GULP)) foil(g, maw.x, maw.y, AK.T('IT CHOKED!'), AK.T('The attack is off: strike'));
          else if (!bs.charging && h.t > 1.2) finish(g); // заряд сбит
        }
      }
      if (to) { // пружина без перелёта
        const w = K * dt, a = Math.exp(-w), dx = x - to[0], dy = y - to[1], jx = (vx + K * dx) * dt, jy = (vy + K * dy) * dt;
        x = to[0] + (dx + jx) * a; y = to[1] + (dy + jy) * a; vx = (vx - K * jx) * a; vy = (vy - K * jy) * a;
      }
      if (to || h.phase === 'dash') { offX = x - lx; offY = y - ly; } else {
        // домой: из-под ракетки уходит сразу, даже оглушённый
        const low = y > 470, e = Math.exp(-(low ? raw * 4 : dt * 1.9)), ox = x, oy = y;
        offX *= e; offY *= e; x = lx + offX; y = ly + offY;
        if (dt > 0) { vx = (x - ox) / dt; vy = (y - oy) / dt; }
      }
      h.out += (out - h.out) * ease(dt, out ? 4.5 : 6);
      h.pull += (pull - h.pull) * ease(raw, pull ? 5 : 7);
      if (h.pull > 0.05) drag(g, dt);
      h.tilt += (clamp(Math.atan2(vy, Math.abs(vx) + 60) * 0.45, -0.32, 0.4) - h.tilt) * ease(dt, 3);
      return [x, y];
    };

    // Мячи на пути броска: что перед пастью — в пасть, остальные вода отбрасывает вверх, а не под ракетку
    function sweep(g) {
      for (const b of g.balls) {
        if (b.stuck || b.bub || b.grip || b.dead) continue;
        const dx = b.x - maw.x, dy = b.y - maw.y, d = Math.hypot(dx, dy);
        if (d > 150 || dy < -60) continue;
        if (o.teeth() >= 3 && !o.fed() && d < 100) b.pass = { hand: maw, t: 0.12 };
        else { const v = Math.hypot(b.vx, b.vy) || bs.api.speed(), s = Math.sign(dx) || 1; b.vx = 0.62 * s * v; b.vy = -0.78 * v; b.pass = { hand: maw, t: 0.4 }; }
      }
    }
    // Клацнул
    function snap(g) {
      const p = g.paddle, hit = Math.abs(p.x - maw.x) < p.hw + BITE_W;
      h.miss = hit ? 0 : 1; shown.lunge = true; go('stuck');
      bs.api.sfx('chomp', pan(maw.x)); bs.api.slam(maw.x, true); vx = vy = 0;
      if (hit) bs.api.bite(maw.x, TEETH, h.weak > 0);
      else bs.api.sparks(maw.x, ty, 14, [1, 0.9, 0.7], 260);
    }
    function shootFry(g, spread, v) {
      const [a, b] = aim(g, maw.x, maw.y, shotSpeed(bs, v), spread);
      const s = bs.api.shoot(maw.x, maw.y, a, b, 'fry', [0.4, 1, 0.85]);
      if (s) s.home = h.weak ? 0 : 0.35;
    }
    const fan = g => { for (const i of [-1, 0, 1]) shootFry(g, i * 0.32, 185); bs.api.sfx('bossShot', 'fry', pan(maw.x)); bs.recoil = 1; };
    // Водоворот заворачивает мячи и бонусы: они кружат перед ним и всё ближе к пасти. Кружащий мяч тела не задевает
    function drag(g, dt) {
      const k = h.pull, whole = o.teeth() >= 3 && !o.fed();
      for (const b of g.balls) {
        if (b.stuck || b.bub || b.grip || b.dead || b.pass?.t > 0.2) continue;
        const dx = maw.x - b.x, dy = maw.y - b.y, d = Math.hypot(dx, dy) || 1;
        if (d > REACH) continue;
        const by = Math.atan2(b.vy, b.vx), in0 = Math.atan2(dy, dx), side = Math.sign(dx * b.vy - dy * b.vx) || 1;
        let da = in0 + side * SWIRL * clamp((d - 60) / 90, 0, 1) - by;
        da -= TAU * Math.round(da / TAU);
        const w = TURN * k * (1 - d / REACH) ** 0.5 * dt, a = clamp(da, -w, w), c = Math.cos(a), s = Math.sin(a), v = b.vx;
        b.vx = v * c - b.vy * s; b.vy = v * s + b.vy * c;
        if (whole && k > 0.4 && d < REACH * 0.8) b.pass = { hand: maw, t: 0.1, swim: true };
      }
      for (const u of g.powerups || []) {
        if (u.dead) continue;
        const dx = maw.x - u.x, dy = maw.y - u.y, d = Math.hypot(dx, dy) || 1;
        if (d > REACH) continue;
        const v = 330 * k * (1 - d / REACH) ** 0.5 * dt;
        u.x += (dx / d) * v; u.y += (dy / d) * v;
        if (d < 34) { u.dead = true; bs.api.sfx('gulp', pan(maw.x)); bs.api.burst(maw.x, maw.y, [1, 0.8, 0.4], 0); }
      }
    }

    // ---------- Рисунок ----------
    // Куда бросится: два ряда светящихся зубов сходятся вокруг этого места
    h.bite = t => {
      const m = h.mark();
      if (!m) return;
      const near = U.smooth(m.k), shut = h.phase === 'dash' ? clamp(h.t / DASH, 0, 1) : 0, open = lerp(lerp(74, 40, near), 6, shut);
      const a = Math.min(1, m.k * 4) * (m.lock ? 1 : 0.55 + 0.2 * Math.sin(t * 13)), col = m.lock ? TEETH : [1, 0.72, 0.4], hw = 62;
      R.lit(0);
      R.color(col[0], col[1], col[2], 0.22 * a, 1); R.soft(m.x, m.y, 90);
      AK.Rays.haze(maw.x, maw.y, m.x, m.y, t, { col, w: 16, w1: 46, k: 0.5 * a * near, seed: 5 });
      for (const side of [-1, 1]) {
        const c = 24; // десна: дуга, выгнутая наружу
        for (let i = 0; i < c; i++) { const u = (i / (c - 1)) * 2 - 1; X[i] = m.x + u * hw * 1.12; Y[i] = m.y + side * (open + 20 * (1 - u * u) - 8); W[i] = 7; A[i] = 1 - u * u * 0.7; }
        R.color(col[0], col[1], col[2], 0.45 * a, 1); R.ribbon(X, Y, W, A, c);
        for (let i = 0; i < 7; i++) {
          const u = (i - 3 + (side > 0 ? 0.25 : -0.25)) / 3.4, x1 = m.x + u * hw, y1 = m.y + side * (open + 20 * (1 - u * u) - 8), l = (i % 2 ? 22 : 30) * (1 - 0.3 * u * u), w = 6.5, bent = 3 * u;
          AK.BossKit.tongue(x1 - w, y1, x1 + w, y1, x1 + bent, y1 - side * l * 0.55, x1 - bent, y1 - side * l, [lerp(col[0], 1, 0.4), lerp(col[1], 1, 0.4), lerp(col[2], 1, 0.35)], col, 0.8 * a);
        }
      }
    };
    // Водоворот: рукава закручиваются в пасть, по ним бегут пузырьки
    h.whirl = t => {
      if (h.pull < 0.04) return;
      const k = Math.min(1, h.pull * 1.4), s = -Math.sign(q.f) || 1, m = 28; // ослабленный тоже хорошо виден
      R.lit(0);
      R.color(SEA[0], SEA[1], SEA[2], 0.16 * k, 1); R.soft(maw.x, maw.y, 130);
      for (let j = 0; j < 11; j++) {
        const z = (j / 11) * TAU + t * 2.6 * s, r1 = REACH * (0.8 + 0.2 * U.hash(j, 4, 1)) * (0.45 + 0.55 * k), wide = 9 + 6 * U.hash(j, 2, 1);
        for (let i = 0; i < m; i++) {
          const u = i / (m - 1), r = 16 + (r1 - 16) * u ** 1.35, w = z - s * 2.9 * (1 - (1 - u) ** 1.7);
          X[i] = maw.x + Math.cos(w) * r; Y[i] = maw.y + Math.sin(w) * r * 0.95;
          W[i] = wide * (0.35 + 0.9 * u); A[i] = Math.sin(Math.PI * Math.min(1, u * 1.02)) ** 0.6 * (0.3 + 0.7 * (0.5 + 0.5 * Math.sin(u * 13 + t * 11 + j * 2)) ** 1.5);
        }
        R.color(SEA[0], SEA[1], SEA[2], 0.62 * k, 1); R.ribbon(X, Y, W, A, m);
      }
      // Край: пенный вал. За ним вода спокойна, и мяч летит, как летел
      const on = clamp(k * 2.4, 0, 1), rr = REACH * (0.7 + 0.3 * on);
      for (const [w, a, sh, sp] of [[15, 0.26, 0, 0.5], [4.5, 0.62, 2, 0.9]]) {
        for (let i = 0; i < RIM; i++) {
          const z = (i / (RIM - 1)) * TAU, r = rr + 5 * Math.sin(z * 7 + t * 2.3 * s + sh) + 3 * Math.sin(z * 11 - t * 3.1 * s + sh);
          X[i] = maw.x + Math.cos(z) * r; Y[i] = maw.y + Math.sin(z) * r;
          W[i] = w * (0.75 + 0.35 * Math.sin(z * 5 + t * sp * s)); A[i] = 0.5 + 0.5 * Math.sin(z * 9 - t * 4 * s + sh * 2);
        }
        R.color(0.72, 0.97, 1, a * on, 1); R.ribbon(X, Y, W, A, RIM);
      }
      for (let i = 0; i < 26; i++) {
        const z = U.hash(i, 7, 1) * TAU + t * s * (0.35 + 0.2 * U.hash(i, 8, 1)), r = rr + 9 * Math.sin(t * 2 + i * 1.7);
        R.color(0.9, 1, 1, 0.6 * on, 1); R.ring(maw.x + Math.cos(z) * r, maw.y + Math.sin(z) * r, 2 + 3 * U.hash(i, 9, 1), 0.35);
      }
      for (let i = 0; i < 24; i++) {
        const u = (t * (0.5 + 0.4 * U.hash(i, 3, 1)) + U.hash(i, 1, 1)) % 1, r = 262 * (1 - u) ** 1.3 + 14, w = U.hash(i, 5, 1) * TAU + s * (t * 1.4 + 3.4 * u * u);
        R.color(0.85, 1, 1, 0.75 * k * Math.sin(u * Math.PI), 1); R.ring(maw.x + Math.cos(w) * r, maw.y + Math.sin(w) * r * 0.95, 2.5 + 2.5 * U.hash(i, 6, 1), 0.35);
      }
    };
    // Само пространство тоже закручивается (renderer.js, как у тарелки); рядом с мячом слабее: он виден не там, где летит
    bs.rift = g => {
      const k = h.pull;
      if (k < 0.04 || !bs.born) return null;
      let near = 0;
      for (const b of g.balls) if (!b.stuck && !b.grip) near = Math.max(near, 1 - Math.hypot(b.x - maw.x, b.y - maw.y) / 190);
      const calm = (still?.matches ? 0.2 : 1) * (1 - 0.75 * clamp(near * 1.6, 0, 1));
      return { x: maw.x, y: maw.y, r: 150, twist: -0.5 * (Math.sign(q.f) || 1) * k * calm, pinch: 0.2 * k * calm, wave: 4 * k * calm, t: -bs.t };
    };
    return h;
  };
})(window.AK);
