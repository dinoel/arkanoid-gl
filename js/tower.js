'use strict';
// «Часовая башня» — головоломка в несколько этажей. На каждом живёт заводная игрушка, уменьшенная копия босса (mini.js),
// и у каждой свой секрет: в лоб её не взять, корпус у неё жестяной. Разгадал — башня опускается в море на этаж, сверху
// выезжает следующий, а на последнем ждёт мастер, который их завёл, — Механическое солнце.
// Геометрия этажей — в levels.js (floors), здесь — смена этажей, секреты (RULES) и как всё это выглядит.
//   serpent — змей гонится за тем, что светится: подбей бомбу, он её проглотит;
//   angler  — свет горит недолго: запомни комнату. Две лампы сразу ослепят его, тогда бей в фонарь;
//   gorgon  — взгляд третьего глаза тянется за ракеткой: заведи его в зеркало, и она окаменеет сама;
//   phoenix — ни ламп, ни рычагов: мяч загорается от птицы и пережигает верёвки, на которых висит полка с яйцом;
//   sun     — планеты сносят внешнее кольцо, свой же луч, отражённый зеркалом, — внутреннее, а потом бьют в сердце.
(function (AK) {
  const { U, P, R } = AK;
  const { clamp, lerp, TAU } = U;
  const FALL = 860;                     // px, на столько башня уходит вниз
  const WON_T = 2.3, SINK_T = 2.5;      // с: игрушка разваливается; башня опускается
  const FINALE_T = 4.4;                 // с: часы бьют двенадцать
  const TORCH = 4.5;                    // с полёта тлеет мяч, коснувшийся феникса
  const HELP_T = 32;                    // с без успеха — и подсказка подробнее
  const GOLD = [1, 0.76, 0.32], ICE = [0.35, 0.95, 1], ROSE = [1, 0.32, 0.5], GREEN = [0.45, 1, 0.6];
  const ease = (dt, k) => 1 - Math.exp(-dt * k);
  const T_ = (s, ...a) => AK.T(s, ...a);
  const Tower = AK.Tower = { from: null };
  let api = null;                       // game.js: звуки, осколки, волны, подача
  Tower.init = a => { api = a; };

  const say = (G, title, sub, t = 2.4) => { if (!G.demo) AK.UI.banner(T_(title), T_(sub), t); };
  const charge = (G, x) => { if (G.focus) AK.Focus.charge(G, { kind: 'key', x }); };
  const brickOf = (G, pred) => G.bricks.find(k => k.alive && k.pz && pred(k));
  const lit = (G, g) => AK.Puzzle.flipped(G, g);
  // Погасить лампу группы g
  const off = (G, g) => { delete G.puzzle.timers[g]; if (G.puzzle.flip[g]) AK.Puzzle.toggle(G, g, brickOf(G, k => k.pz.fires === g) || G.paddle, api); };
  // Повернуть зеркало насовсем: новое основное положение; на вид доезжает плавно (puzzle.js turnMirrors)
  function turnTo(G, k, ang, turn) {
    k.bang = ang; k.pz.turn = turn;
    k.ang = ang + (lit(G, k.pz.group) ? turn : 0);
    P.transform(k.local, k.x, k.y, k.ang, k.world); P.transform(k.inset, k.x, k.y, k.ang, k.worldIn);
  }
  // Игрушка ранена: вздрагивает, сыплются искры
  function hurt(G, m, x, y, hp) {
    const c = m.core;
    c.hp = Math.max(0, hp); m.bs.hurt = 1; m.bs.coreHp = c.hp; m.bs.recoil = 1;
    for (const k of m.parts) if (k.alive) k.flash = Math.max(k.flash, 0.5);
    api.sfx('bossHurt', api.pan(x)); api.sparks(x, y, 26, GOLD, 420); api.wave(x, y, 120); api.shake(6);
    for (let i = 0; i < 6; i++) api.crumb(x, y, [0.95, 0.75, 0.4]);
    G.score += 500; api.popup(x, 500, 1, GOLD, y - 26);
  }

  // Последний акт: с каждым ударом солнце чаще стреляет, а планеты-щиты кружат быстрее
  function bs3(m, n) { m.bs.period = 3 - 0.7 * n; m.bs.om[3] = 0.3 + 0.28 * n; }

  // ---------- Секреты этажей ----------
  // boss — какой игрушка собирается (mini.js); start, step(T, dt, play) — правила; hit(T, k, b, x, y) — мяч попал в живую
  // часть игрушки или в особый кирпич: true — удар разобран; marks — куда сейчас бить; done — [сделано, всего]
  const RULES = {
    // ---------- Змей ----------
    serpent: {
      boss: { kind: 'serpent', s: 0.62, x: 360, y: 262, brass: 0.35, shot: 0.9, init(bs) {
        bs.swift = 1.5; bs.period = 5.2; bs.cool = 5;
        bs.area = { x: 360, y: 300, w: 330, h: 170, x0: -50, x1: 770, y0: 36, y1: 560, low: 590 };
      } },
      tip: 'It hunts whatever glows: wake a bomb and let it feed',
      help: () => 'Steel mirrors and timed lamps lead to the bombs',
      start(T) { T.left = 3; T.bait = null; T.belly = null; T.fed = 0; },
      step(T, dt, play) {
        const { G, m } = T, bs = m.bs, h = bs.core;
        for (const k of G.bricks) if (k.alive && k.pz?.treat && k.pz.fly) {
          const f = k.pz.fly, u = Math.min(1, (f.t += dt) / 0.9), w = u * u * (3 - 2 * u), [x1, y1] = k.pz.to;
          k.bx = lerp(f.x, x1, w); k.by = lerp(f.y, y1, w) - 60 * Math.sin(Math.PI * u) + (u < 1 ? 0 : 5 * Math.sin(f.t * 3));
          k.ang = 0.5 * Math.sin(f.t * 4); k.x = k.bx; k.y = k.by; k.dirty = true;
          if (Math.random() < dt * 30) api.sparks(k.x, k.y - 12, 1, [1, 0.8, 0.35], 120);
          if (u >= 1 && !T.bait && !T.belly) { T.bait = k; bs.bait = { get x() { return m.vx(k.x); }, get y() { return m.vy(k.y); } }; api.sfx('bossRoar', api.pan(k.x)); }
        }
        if (T.belly) { // ком идёт по телу
          const segs = bs.segs.filter(k => k.alive), b = T.belly;
          b.pos += dt * 7;
          segs.forEach((k, i) => { k.show = 1 + 0.6 * Math.exp(-((i - b.pos) ** 2) / 1.6); });
          if (b.pos < Math.min(5.5, segs.length)) return;
          for (const k of bs.segs) k.show = 1;
          T.belly = null; T.fed++;
          const last = T.fed >= 3, gone = last ? segs : segs.slice(-Math.ceil(bs.segs.length / 3)), at = segs[Math.min(5, segs.length - 1)] || h;
          api.boom(at.x, at.y, last ? 1.6 : 1.1); api.sfx('explode', api.pan(at.x)); api.wave(at.x, at.y, 190); api.shake(10); api.slow(0.5);
          if (last) { hurt(T.G, m, h.x, h.y, 0); m.api.destroy(h, true); T.win(h); return; }
          for (const k of gone) { m.api.destroy(k, false); api.boom(k.x, k.y, 0.45); }
          hurt(T.G, m, at.x, at.y, h.maxHp - T.fed);
          bs.daze = 1.3; bs.swift = 1.5 + 0.28 * T.fed; bs.period = 5.2 - 0.9 * T.fed;
          charge(G, at.x);
          say(G, 'INDIGESTION!', T.fed === 1 ? 'Two more bombs' : 'One more bomb', 2);
          return;
        }
        if (T.bait && play) {
          const k = T.bait, mx = h.x + Math.cos(h.ang) * 22, my = h.y + Math.sin(h.ang) * 22;
          if (Math.hypot(k.x - mx, k.y - my) > k.rad * 0.5 + 16) return;
          k.alive = false; T.bait = null; bs.bait = null; T.belly = { pos: -1 };
          api.sfx('chomp', api.pan(k.x)); api.sfx('gulp', api.pan(k.x)); api.sparks(k.x, k.y, 16, [1, 0.7, 0.3], 300);
        }
      },
      hit(T, k) {
        if (!k.pz?.treat) return false;
        k.pz.fly = { t: 0, x: k.x, y: k.y }; k.ghost = true; k.hp = k.maxHp; k.flash = 1;
        T.G.focus && (T.G.focus.gridDirty = true);
        api.sfx('arm', api.pan(k.x), 1); api.sparks(k.x, k.y, 14, [1, 0.7, 0.3], 260); charge(T.G, k.x);
        return true;
      },
      marks: T => T.G.bricks.filter(k => k.alive && k.pz?.treat && !k.ghost),
      done: T => [T.fed, 3],
    },

    // ---------- Удильщик ----------
    angler: {
      boss: { kind: 'angler', s: 0.56, x: 360, y: 212, at: [360, 268], hp: 3, brass: 0.28, shot: 0.9, dark: 1, init(bs) { bs.period = 6; bs.cool = 7; } },
      tip: 'Two lamps at once will blind it. Remember where they are',
      help: T => (T.blind > 0 ? 'Strike its lantern' : 'One lamp at the left wall, one at the right. Light both'),
      hold: [10, 8.5, 7.5],
      start(T) { T.round = 0; T.show = 3.4; T.blind = 0; T.night = 0; this.set(T); },
      set(T) { for (const k of T.G.bricks) if (k.pz?.hold) k.pz.hold = this.hold[T.round]; },
      step(T, dt, play) {
        const { G, m } = T, bs = m.bs, both = lit(G, 'a') && lit(G, 'b');
        if (play) T.show = Math.max(0, T.show - dt);
        const left = both ? Math.min(G.puzzle.timers.a ?? 0, G.puzzle.timers.b ?? 0) : 0;
        if (left > 0 && T.blind <= 0) { // ослеп
          api.sfx('whoosh'); api.wave(bs.core.x, bs.core.y, 160); api.shake(5); bs.hurt = 0.6; charge(G, bs.core.x);
          say(G, 'BLINDED!', 'Strike its lantern', 1.9);
        }
        T.blind = left;
        bs.daze = left > 0 ? 0.2 : Math.min(bs.daze, 0.1);
        bs.glare = left > 0 || T.show > 0 ? 0.5 : 0; bs.sated = left > 0;
        bs.core.tin = !(left > 0);
        T.night += ((bs.born && !bs.dying && !(left > 0) && T.show <= 0 && T.phase === 'play' ? 1 : 0) - T.night) * ease(dt, left > 0 || T.phase !== 'play' ? 7 : 2.2);
      },
      hit(T, k, b, x, y) {
        const { G, m } = T, c = m.core;
        if (k !== c) return false;
        hurt(G, m, x, y, c.hp - 1);
        T.round++;
        if (c.hp <= 0) { api.finale(); m.api.destroy(c, true); T.win(c); return true; }
        off(G, 'a'); off(G, 'b'); T.blind = 0; this.set(T);
        api.sfx('bossRoar', api.pan(c.x));
        say(G, 'LIGHTS OUT', T.round === 1 ? 'Twice more. The lamps burn shorter' : 'One last time', 2);
        return true;
      },
      marks(T) { return T.blind > 0 ? [T.m.core] : T.night > 0.6 ? [] : T.G.bricks.filter(k => k.alive && k.pz?.hold && !lit(T.G, k.pz.fires)); },
      done: T => [T.round, 3],
    },

    // ---------- Горгона ----------
    gorgon: {
      boss: { kind: 'gorgon', s: 0.6, x: 360, y: 206, hp: 2, brass: 0.18, anchor: bs => [bs.cx ?? 360, 310], init(bs) { bs.single = true; bs.period = 2.6; bs.cool = 3; } },
      tip: 'Turn a mirror, then hide behind it and wait for her gaze',
      help: T => (T.stone > 0 ? 'Strike her before she wakes' : T.round ? 'Light both lamps, then stand behind a mirror' : 'Light a lamp, then stand behind its mirror'),
      start(T) {
        T.round = 0; T.back = 0; T.stone = 0; T.path = []; T.stop = null;
        T.mirrors = T.G.bricks.filter(k => k.kind === 'mirror' && k.pz.group);
        T.m.bs.block = () => T.stop;
        this.set(T);
      },
      // Как должны стоять зеркала: в первый раз каждое шлёт взгляд прямо назад, во второй — одно другому
      set(T) {
        const e = [360, 206 - 0.6 * 1.15 * 38];
        for (const k of T.mirrors) {
          const o = T.mirrors.find(q => q !== k), unit = (x, y) => { const l = Math.hypot(x, y); return [x / l, y / l]; };
          const u = unit(e[0] - k.x, e[1] - k.y), v = T.round ? unit(o.x - k.x, o.y - k.y) : u, n = unit(u[0] + v[0], u[1] + v[1]);
          let good = Math.atan2(n[1], n[0]) + Math.PI / 2;
          good = Math.atan2(Math.sin(good), Math.cos(good));
          if (good > Math.PI / 2) good -= Math.PI; if (good < -Math.PI / 2) good += Math.PI;
          const turn = (k.x < 360 ? 1 : -1) * (T.round ? 1.15 : 1);
          turnTo(T.G, k, good - turn, turn);
        }
      },
      // Путь взгляда: от глаза к ракетке, а у зеркала — дальше, куда оно отразит
      trace(T) {
        const { G, m } = T, bs = m.bs, c = bs.core, y1 = G.paddle.y - 4;
        let x = c.x, y = c.y, dx = m.X(bs.aimX) - x, dy = m.Y(bs.aimY) - y, d = Math.hypot(dx, dy) || 1, last = null;
        T.path = [x, y]; T.stop = null; T.hits = false; dx /= d; dy /= d;
        for (let n = 0; n < 5; n++) {
          let best = Infinity, hit = null, nx = 0, ny = 0;
          for (const k of G.bricks) {
            if (!k.alive || k.ghost || k === last || k.mini || (k.kind !== 'mirror' && !G.isFixed(k))) continue;
            const v = k.world;
            for (let i = 0; i < v.length; i += 2) {
              const j = (i + 2) % v.length, ex = v[j] - v[i], ey = v[j + 1] - v[i + 1], q = dx * ey - dy * ex;
              if (Math.abs(q) < 1e-6) continue;
              const ax = v[i] - x, ay = v[i + 1] - y, t = (ax * ey - ay * ex) / q, u = (ax * dy - ay * dx) / q;
              if (t > 1 && u >= 0 && u <= 1 && t < best) { best = t; hit = k; const l = Math.hypot(ex, ey); nx = ey / l; ny = -ex / l; }
            }
          }
          // назад в неё саму
          if (n) {
            const ax = m.X(bs.cx) - x, ay = c.y + 26 - y, along = ax * dx + ay * dy;
            if (along > 0 && along < best && Math.abs(ax * dy - ay * dx) < 46) { T.path.push(x + dx * along, y + dy * along); T.hits = true; return; }
          }
          const edge = Math.min(dy > 0 ? (y1 - y) / dy : dy < 0 ? (G.T - y) / dy : Infinity, dx > 0 ? (G.R - x) / dx : dx < 0 ? (G.L - x) / dx : Infinity);
          const s = Math.min(best, edge);
          x += dx * s; y += dy * s; T.path.push(x, y);
          if (!hit || edge < best) return;
          if (!n) T.stop = { x: m.vx(x), y: m.vy(y) };
          if (hit.kind !== 'mirror') return;
          const f = 2 * (dx * nx + dy * ny); dx -= f * nx; dy -= f * ny; last = hit;
        }
      },
      step(T, dt, play) {
        const { G, m } = T, bs = m.bs, c = bs.core;
        if (T.stone > 0) {
          if (play) T.stone -= dt;
          m.tone.f = clamp(T.stone / 0.6, 0, 1);
          if (T.stone < 1.4 && Math.random() < dt * 20) { const k = m.parts[Math.floor(Math.random() * m.parts.length)]; if (k.alive) api.crumb(k.x, k.y, [0.8, 0.8, 0.76]); }
          if (T.stone <= 0) { this.wake(T); say(G, 'SHE WOKE UP', 'Send the gaze back once more', 2); }
          return;
        }
        this.trace(T);
        T.back = bs.open > 0.6 && T.hits && play ? T.back + dt : Math.max(0, T.back - dt);
        if (T.back > 0 && Math.random() < dt * 40) api.sparks(c.x + (Math.random() - 0.5) * 60, c.y + 26 + (Math.random() - 0.5) * 50, 1, GREEN, 160);
        if (T.back < 0.32) return;
        T.back = 0; T.stone = 7.5;
        m.frozen = true; bs.gazeT = bs.open = bs.charge = 0; bs.charging = false;
        m.tone = { col: [0.86, 0.86, 0.82], f: 0, mat: 'stone' }; m.shell(false);
        api.sfx('petrify', api.pan(c.x)); api.wave(c.x, c.y, 170); api.shake(8); charge(G, c.x);
        for (let i = 0; i < 8; i++) api.dust(c.x + (Math.random() - 0.5) * 130, c.y + (Math.random() - 0.5) * 120, 40, [0.7, 0.7, 0.66]);
        say(G, 'TURNED TO STONE!', 'Strike her before she wakes', 2);
      },
      wake(T) { T.stone = 0; T.m.frozen = false; T.m.tone = null; T.m.shell(true); T.m.bs.cool = 1.6; api.sfx('crumble', api.pan(T.m.core.x)); },
      hit(T, k, b, x, y) {
        const { G, m } = T, c = m.core;
        if (!k.mini || T.stone <= 0) return false;
        hurt(G, m, x, y, c.hp - 1); T.round++;
        for (const q of m.parts) if (q.alive && Math.random() < 0.5) api.crumb(q.x, q.y, [0.82, 0.82, 0.78]);
        if (c.hp <= 0) { m.frozen = false; api.finale(); m.api.destroy(c, true); T.win(c); return true; }
        // каменные змеи отломились, она злее, а зеркала сбиты: теперь нужны оба
        for (const q of m.parts) if (q.alive && (q.boss === 'fang' || (q.boss === 'cell' && Math.random() < 0.35))) m.api.destroy(q, false);
        this.wake(T); m.bs.period = 2; off(G, 'a'); off(G, 'b'); this.set(T);
        say(G, 'THE MIRRORS TURNED', 'Now the gaze has to bounce from both', 2.6);
        return true;
      },
      marks(T) {
        if (T.stone > 0) return [T.m.core];
        const ready = T.mirrors.filter(k => lit(T.G, k.pz.group)), need = T.round ? 2 : 1;
        return ready.length >= need ? [] : T.G.bricks.filter(k => k.alive && k.kind === 'switch' && !lit(T.G, k.pz.fires));
      },
      // Где стоять: за зеркалом, на продолжении линии от глаза
      stand(T) {
        const c = T.m.core, y = T.G.paddle.y, ready = T.mirrors.filter(k => lit(T.G, k.pz.group));
        if (T.stone > 0 || ready.length < (T.round ? 2 : 1)) return [];
        return ready.map(k => c.x + (k.x - c.x) * (y - c.y) / (k.y - c.y));
      },
      done: T => [T.round, 2],
      over(T, t) {
        const bs = T.m.bs, p = T.path;
        if (T.stone > 0 || bs.open <= 0.02 || p.length < 6) return;
        for (let i = 2; i + 3 < p.length; i += 2) {
          AK.Rays.beam(p[i], p[i + 1], p[i + 2], p[i + 3], t, { col: GREEN, w0: 11, w1: 12, a: 0.5, power: bs.open, amp: 5, seed: i });
          R.color(...GREEN, 0.4 * bs.open, 1); R.soft(p[i], p[i + 1], 38); R.color(1, 1, 1, 0.35 * bs.open, 1); R.soft(p[i], p[i + 1], 15);
        }
        if (T.hits) { const x = p[p.length - 2], y = p[p.length - 1], q = T.back / 0.32; R.color(...GREEN, 0.35 * bs.open, 1); R.soft(x, y, 56 + 40 * q); }
      },
    },

    // ---------- Феникс ----------
    phoenix: {
      boss: { kind: 'phoenix', s: 0.6, x: 360, y: 226, at: [360, 262], hp: 2, brass: 0.22, shot: 0.85, init(bs) { bs.again = true; bs.period = 5; bs.cool = 4; } },
      tip: 'The bird is on fire, and the ball will catch it',
      help: T => (T.egg ? 'Light the ball from the egg and aim it at a rope' : 'Aim a burning ball at a rope: the shelves will tip and the egg will roll into the sea'),
      start(T) {
        const { G, m } = T, k = G.bricks.filter(q => q.pz?.shelf); // полка, её бортик, вторая полка, её бортик
        T.egg = null; T.away = 0; T.told = T.sunk = T.dry = T.hot = false; T.fire = [];
        T.hangs = [AK.Ropes.hang(k[0], k[1]), AK.Ropes.hang(k[2], k[3])]; T.nest0 = k[0].bx;
        m.shell(false); m.home = [m.x, m.y];
      },
      // Какую верёвку жечь дальше: та, что уронит яйцо с верхней полки, потом та, что уронит с нижней
      next(T) {
        const [a, b] = T.hangs, L = AK.Ropes, down = T.egg && T.egg.y > a.y + 60;
        const free = h => h.gone || !h.list[h.lee < 0 ? 1 : 0].whole || h.list[h.lee < 0 ? 1 : 0].fire;
        if (!down && !free(a)) return L.target(a, -a.lee);
        return !a.list[0].whole && !a.list[1].whole && !down ? null : free(b) ? null : L.target(b, -b.lee);
      },
      // Мяч коснулся огня — тлеет TORCH секунд полёта; занялся заново — даётся прицел
      torch(T, b, x) {
        if (!b) return;
        const { G } = T, fresh = !(b.torch > 0);
        b.torch = TORCH;
        if (!fresh) return;
        api.sfx('ignite', api.pan(b.x)); api.sparks(b.x, b.y, 18, [1, 0.6, 0.2], 340); charge(G, x);
        if (!T.hot) { T.hot = true; say(G, 'THE BALL CAUGHT FIRE', 'Aim it at a rope and it will burn through', 2.4); }
      },
      step(T, dt, play) {
        const { G, m, hangs } = T, bs = m.bs, c = bs.core, e = T.egg;
        for (const q of T.fire) if ((q.t -= dt) <= 0 && q.k.alive && !e) { // огонь перебегает с пера на перо
          m.api.destroy(q.k, false); api.boom(q.k.x, q.k.y, 0.35); api.embers(q.k.x, q.k.y); api.sfx('brickBreak', 5 + (T.fire.length % 5), 0.6, api.pan(q.k.x));
        }
        T.fire = e ? [] : T.fire.filter(q => q.t > 0);
        if (T.phase === 'play') for (const b of G.balls) {
          const x0 = b.tx ?? b.x, y0 = b.ty ?? b.y;
          b.tx = b.x; b.ty = b.y;
          if (b.stuck || Math.hypot(b.x - x0, b.y - y0) > 60) continue;
          if (b.torch > 0 && (b.torch -= dt) <= 0) { b.torch = 0; api.sfx('steam', api.pan(b.x)); api.puff(b.x, b.y, [0.5, 0.5, 0.55], 14, 0.5, 2); }
          const hot = b.torch > 0 && b.precise; // пылает только прицельный бросок, от отскоков мяч едва тлеет
          for (const h of hangs) {
            const what = AK.Ropes.touch(h, b, x0, y0, hot, api);
            if (what === 'fire') { b.torch = 0; charge(G, b.x); break; } // весь огонь ушёл в верёвку: один огонь — одна верёвка
            else if (what === 'dry' && b.torch > 0) api.puff(b.x, b.y, [0.4, 0.36, 0.33], 16, 0.5);
            else if (what === 'dry' && b.precise && !T.dry && T.stuck > 4) { T.dry = true; say(G, 'THE ROPE HOLDS', 'Set the ball on fire first', 2); }
          }
        }
        hangs.forEach(h => { const snap = AK.Ropes.step(h, dt, api); if (snap && snap === h.lee && h.list[snap > 0 ? 0 : 1].whole) say(G, 'IT LEANS THE WRONG WAY', 'Burn the other rope too', 2.2); });
        if (!e) {
          T.away = Math.max(0, T.away - dt / 0.9); // вылупился — взлетает с полки на своё место
          const w = U.smooth(T.away);
          m.x = lerp(m.home[0], T.nest?.[0] ?? 0, w); m.y = lerp(m.home[1], T.nest?.[1] ?? 0, w);
          return;
        }
        if (!bs.state().egg) { // не успел
          T.egg = null; T.nest = [e.x, e.y]; T.away = 1;
          c.hp = c.maxHp = 2; bs.coreHp = 2; bs.void = true; m.shell(false);
          say(G, 'IT HATCHED', 'Burn the bird once more', 2.2);
          return;
        }
        if (!play) return;
        const rad = 20, p = G.paddle;
        e.vy += 1000 * dt; e.x += e.vx * dt; e.y += e.vy * dt;
        for (const h of hangs) AK.Ropes.roll(h, e, rad, dt, api);
        if (e.x < G.L + rad || e.x > G.R - rad) { e.x = clamp(e.x, G.L + rad, G.R - rad); e.vx *= -0.6; }
        e.a += e.vx * dt / rad; e.cool -= dt;
        // ракетка отбивает яйцо вверх — ловить его не надо
        if (e.vy > 0 && e.y > p.y - p.r - rad && e.y < p.y + p.r && Math.abs(e.x - p.x) < p.hw + p.r + 6) {
          e.vy = -720; e.vx = clamp((e.x - p.x) * 5 + p.vx * 0.3, -260, 260); e.y = p.y - p.r - rad;
          api.sfx('bump', api.pan(e.x)); api.sparks(e.x, p.y - p.r, 14, [1, 0.7, 0.35], 280);
          if (!T.told) { T.told = true; say(G, 'LET IT FALL!', 'The egg must sink', 1.6); }
        }
        m.x = e.x; m.y = e.y;
        const sea = AK.Water.on ? AK.Water.shoreAt(e.x) + 6 : p.y + 24;
        if (e.y > Math.max(sea, p.y + 18)) { // утонуло
          T.egg = null; T.nest = [e.x, e.y];
          api.slam(e.x); api.sfx('steam', api.pan(e.x)); api.finale();
          for (let i = 0; i < 10; i++) api.puff(e.x + (Math.random() - 0.5) * 80, e.y - Math.random() * 50, [0.85, 0.88, 0.92], 22 + Math.random() * 26, 0.7 + Math.random() * 0.5, 2);
          hurt(G, m, e.x, e.y, 0); m.api.destroy(c, true); T.win(c); T.sunk = true;
        }
      },
      hit(T, k, b, x, y) {
        const { G, m } = T, bs = m.bs, c = m.core;
        if (!k.mini) return false;
        this.torch(T, b, x);
        if (k !== c) { // перья горят: от удара занимаются и соседние
          const near = m.parts.filter(q => q.alive && q !== c && q !== k && Math.hypot(q.x - k.x, q.y - k.y) < 66 && !T.fire.some(f => f.k === q));
          near.sort((p, q) => Math.hypot(p.x - k.x, p.y - k.y) - Math.hypot(q.x - k.x, q.y - k.y)).slice(0, 6).forEach((q, i) => { q.flash = 1; T.fire.push({ k: q, t: 0.1 + 0.09 * i }); });
          return false;
        }
        if (T.egg) { // тяжёлое: от мяча только качнётся, а мяч об него загорится
          const e = T.egg;
          if (e.cool > 0) return true;
          e.vx += (e.x >= x ? 1 : -1) * 60; e.vy -= 40; e.cool = 0.12; c.flash = 1;
          api.sfx('bump', api.pan(x)); api.sparks(x, y, 16, [1, 0.75, 0.4], 320); charge(G, x);
          return true;
        }
        hurt(G, m, x, y, c.hp - 1); charge(G, x);
        if (c.hp > 0) return true;
        m.within(() => bs.cheat(c)); // сгорел: остаётся яйцо и падает на полку
        const top = T.nest0, at = clamp(c.x, top - 40, top + 40);
        T.egg = { x: c.x, y: c.y, vx: clamp((at - c.x) * 1.4, -150, 150), vy: -60, a: 0, cool: 0.3, on: null };
        say(G, 'IT LEFT AN EGG', 'Drop it into the sea before it hatches', 2.2);
        return true;
      },
      // Горит мяч — к верёвке, не горит — зажечь: о птицу, а потом о яйцо
      marks(T) {
        if (!T.egg) return [T.m.core];
        const rope = this.next(T);
        return !rope ? [] : T.G.balls.some(b => b.torch > 0) ? [rope] : [T.m.core];
      },
      done: T => [T.sunk ? 2 : T.egg ? 1 : 0, 2],
      under(T, t) {
        const a = T.G.focus?.aim, hit = a && a.path ? AK.Ropes.along(T.hangs, a.path) : null;
        for (const h of T.hangs) AK.Ropes.draw(h, t, T.off, hit?.q.h === h ? hit : null, !!a && a.b.torch > 0);
      },
      gi: T => T.hangs.forEach(AK.Ropes.gi),
      // Скоба анкера: игрушка держится на месте по яйцу
      anchor: bs => (bs.state().egg ? [bs.core.V ? bs.core.V.x : 360, bs.core.V ? bs.core.V.y : 262] : null),
    },

    // ---------- Солнце ----------
    sun: {
      boss: { kind: 'sun', s: 0.72, x: 360, y: 262, at: [360, 272], hp: 3, brass: 0, shot: 0.9,
        init(bs) { bs.flat = true; bs.period = 3.4; bs.cool = 4; },
        ahead(m, k, t, a) {
          const c = m.core, w = [0, 0, -0.44, 0.3], n = k.m.ring;
          a.dx = c.vx * t; a.dy = c.vy * t;
          if (n == null) return;
          a.cx = c.x; a.cy = c.y; a.da = (m.bs.om[n] ?? w[n]) * m.bs.fast * t;
        } },
      tip: 'Its planets are bombs: blow the outer ring away',
      help: T => (T.act === 1 ? 'Shoot the planets as they pass' : T.act === 2 ? 'Light a lamp and stand under its mirror' : 'Strike the heart'),
      start(T) {
        T.act = 1; T.dead = new Map(); T.melt = 0; T.hot = 0; T.mirrors = T.G.bricks.filter(k => k.kind === 'mirror'); T.mirror = null;
        T.m.bs.deep = 1120;
        this.arm(T);
      },
      ring: (T, n) => T.m.parts.filter(k => k.alive && k.m.ring === n),
      // Что сейчас живое: планеты, потом ничего, потом сердце
      arm(T) { T.m.shell(true); if (T.act === 1) for (const k of T.m.bs.planets) k.tin = false; if (T.act === 3) T.m.core.tin = false; },
      step(T, dt, play) {
        const { G, m } = T, bs = m.bs, c = bs.core, beam = bs.beam();
        for (const [k, t] of T.dead) { // планета возвращается на орбиту
          if (t - dt > 0) { T.dead.set(k, t - dt); continue; }
          T.dead.delete(k);
          m.api.revive(k); k.ghost = false; k.tin = T.act !== 1; k.show = 1; api.sfx('heal', api.pan(k.x)); api.sparks(k.x, k.y, 12, k.color, 200);
        }
        bs.beams = T.act === 2; T.safe = Math.max(0, (T.safe || 0) - dt);
        // зеркало под солнцем: луч уходит обратно вверх
        const k = T.mirror = T.mirrors.find(q => q.alive && Math.abs(Math.sin(q.ang)) < 0.1 && Math.abs(c.x - q.x) < -q.local[0] + 4), over = !!k;
        bs.stop = over ? m.vy(k.y - 8) : 0;
        T.hot = over && beam > 0.5 && T.act === 2 && play ? T.hot + dt : Math.max(0, T.hot - 2 * dt);
        if (T.hot > 0) {
          const r1 = this.ring(T, T.melt ? 0 : 1);
          if (r1.length && Math.random() < dt * 50) { const q = r1[Math.floor(Math.random() * r1.length)]; q.flash = 1; api.sparks(q.x, q.y, 2, [1, 0.6, 0.2], 200); }
          if (T.hot > 0.5) { // кольцо лопнуло от своего же жара
            T.hot = 0; T.melt++;
            for (const q of T.melt < 2 ? r1 : this.ring(T, 0)) { m.api.destroy(q, false); api.boom(q.x, q.y, 0.5); }
            m.api.destroy(k, false); api.boom(k.x, k.y, 0.8); api.sfx('glass', api.pan(k.x)); // зеркало такого жара не выдерживает
            hurt(G, m, c.x, c.y, c.hp); api.slow(0.5); bs.daze = 1.2; charge(G, c.x);
            if (T.melt >= 2) { T.act = 3; this.arm(T); bs.period = 3; bs.swift = 1; say(G, 'THE HEART IS BARE', 'Three more hits', 2.4); } else say(G, 'IT BURNED ITSELF', 'The mirror burst. Use the other one', 2.4);
          }
        }
        if (T.act === 1 && bs.born && this.ring(T, 2).length <= 2) {
          for (const q of this.ring(T, 2)) { m.api.destroy(q, false); api.boom(q.x, q.y, 0.5); }
          T.act = 2; off(G, 'a'); off(G, 'b'); this.arm(T); hurt(G, m, c.x, c.y, c.hp); charge(G, c.x);
          say(G, 'THE OUTER RING IS GONE', 'Turn a mirror flat and lure the sun above it', 2.8);
        }
      },
      hit(T, k, b, x, y) {
        const { G, m } = T, c = m.core;
        if (k.boss === 'planet' && T.act === 1) {
          const px = k.x, py = k.y;
          k.alive = false; T.dead.set(k, 5.5);
          api.boom(px, py, 1.25); api.sfx('explode', api.pan(px)); api.wave(px, py, 150); api.shake(7); api.slow(0.35); api.sparks(px, py, 26, k.color, 460);
          const near = this.ring(T, 2).filter(q => Math.hypot(q.x - px, q.y - py) < 58);
          for (const q of near) { m.api.destroy(q, false); api.boom(q.x, q.y, 0.4); }
          if (near.length) { G.score += 150 * near.length; api.popup(px, 150 * near.length, 1, GOLD, py - 20); }
          charge(G, px);
          return true;
        }
        if (k !== c || T.act < 3) return false;
        if (T.safe > 0) return true;
        hurt(G, m, x, y, c.hp - 1); T.safe = 2.2;
        if (c.hp > 0) { // вспыхивает и отбрасывает мячи: в упор второй раз не ударить
          for (const q of G.balls) if (!q.stuck && !q.grip) { const a = Math.atan2(q.y - c.y, q.x - c.x) || Math.PI / 2, v = G.targetSpeed(); q.vx = Math.cos(a) * v; q.vy = Math.sin(a) * v; }
          api.wave(c.x, c.y, 260); bs3(m, c.maxHp - c.hp);
          say(G, c.hp === 2 ? 'TWO MORE' : 'ONE MORE', 'Strike the heart', 1.4); return true;
        }
        api.finale(); m.api.destroy(c, true); T.win(c);
        return true;
      },
      marks(T) {
        if (T.act === 1) return T.m.bs.planets.filter(k => k.alive);
        if (T.act === 3) return [T.m.core];
        return this.stand(T).length ? [] : T.G.bricks.filter(k => k.alive && k.pz?.hold && T.mirrors.some(q => q.alive && q.pz.group === k.pz.fires));
      },
      stand: T => (T.act === 2 ? T.mirrors.filter(k => k.alive && lit(T.G, k.pz.group)).map(k => k.x) : []),
      done: T => [Math.min(T.act - 1, 1) + T.melt + 3 - T.m.core.hp, 6],
      over(T, t) {
        const m = T.m, bs = m.bs, k = T.mirror, beam = bs.beam();
        if (!k || !bs.stop || beam < 0.05 || !m.core.alive) return;
        const x = m.core.x, y = k.y - 8;
        AK.Rays.beam(x, y, x, m.core.y + 16, t, { col: [1, 0.62, 0.2], w0: 17, w1: 13, a: 0.9, power: beam, amp: 6, hot: 0.9, strands: 4, seed: 3 });
        R.color(1, 0.75, 0.35, 0.7 * beam, 1); R.soft(x, y, 70); R.color(1, 0.95, 0.8, 0.6 * beam, 1); R.soft(x, y, 26);
      },
    },
  };
  RULES.phoenix.boss.anchor = bs => RULES.phoenix.anchor(bs) || [360, 262];

  // ---------- Этажи ----------
  // Этаж n как обычный уровень: кирпичи из levels.js и к ним — кирпичи игрушки
  function floorOf(T, n) {
    const f = T.floors[n], rule = RULES[f.rule], lv = AK.Puzzle.build({ ...T.def, ...f, floors: null, focus: T.def.focus }, T.seed + n);
    const m = AK.Mini.create(T.G, { seed: 11 + n, ...rule.boss, ...f.boss });
    lv.bricks.push(...m.specs); lv.boss = m; lv.title = T.def.title;
    return lv;
  }
  // Начало уровня: lv — то, что собрал Puzzle.build. С from (чекпойнт) — сразу с нужного этажа
  Tower.enter = (G, lv) => {
    const def = lv.def, from = !G.demo && Tower.from || { floor: 0, gems: [] };
    const T = G.tower = { G, def, floors: def.floors, seed: lv.seedInt, n: Math.min(from.floor, def.floors.length - 1), gems: from.gems.slice(), late: from.floor > 0, phase: 'play', t: 0, off: 0, away: 0, clock: 0, night: 0, stuck: 0, was: 0, toll: 0, greet: from.floor ? 0 : 3.2, old: null, m: null, rule: null };
    T.clock = T.n;
    T.win = at => { if (T.phase === 'play') { T.phase = 'won'; T.t = 0; T.at = at; cleared(T); } };
    return floorOf(T, T.n);
  };
  // Кирпичи этажа на месте, игрушка привязана
  Tower.ready = G => {
    const T = G.tower;
    T.lv = G.lv; T.m = G.boss; T.rule = RULES[T.floors[T.n].rule]; T.phase = 'play'; T.t = T.stuck = T.night = 0; T.egg = null; T.blind = T.stone = 0;
    T.rule.start(T);
    if (G.focus) { if (T.late) G.focus.clean = false; T.late = false; }
  };
  Tower.title = G => T_('FLOOR {0} · {1}', G.tower.n + 1, T_(G.tower.floors[G.tower.n].name));
  // Что объявить в начале: сперва весь уровень, а с чекпойнта — сразу этаж
  Tower.banner = G => {
    const T = G.tower;
    if (G.demo) return;
    if (T.greet) AK.UI.banner(T_(T.def.title).toUpperCase(), T_(T.def.hint), 3); else AK.UI.banner(Tower.title(G), T_(T.rule.tip), 3.6);
  };

  function cleared(T) {
    const { G } = T, last = T.n === T.floors.length - 1;
    for (const s of G.shots) api.puff(s.x, s.y, s.col, 24, 0.3);
    G.shots.length = 0;
    G.score += 1500 + 500 * T.n;
    if (!last) {
      G.lives = Math.min(G.lives + 1, 4);
      if (!G.demo) { Tower.from = { floor: T.n + 1, gems: T.gems.slice() }; AK.UI.floor?.(Tower.from); }
      say(G, 'FLOOR CLEARED', '+1 life', 2);
    } else if (!G.demo) { Tower.from = null; AK.UI.floor?.(null); }
  }

  // Башня пошла вниз: этот этаж уходит в море, следующий выезжает сверху
  function sink(T) {
    const { G } = T, f = G.focus;
    T.old = G.bricks.filter(k => k.alive); T.hung = T.hangs; T.hangs = null;
    for (const k of T.old) { k.motion = null; if (k.pz) k.pz.mt = null; k.bx = k.x; k.by = k.y; k.bang = k.ang; k.vx = k.w = 0; }
    T.n++; T.phase = 'sink'; T.t = 0; T.off = -FALL; T.away = 0;
    const lv = floorOf(T, T.n), add = lv.bricks.map(api.makeBrick);
    G.lv = lv; G.bricks = add; G.boss = lv.boss;
    AK.Puzzle.start(G, lv);
    if (f) { G.focus = AK.Focus.create(G); G.focus.clean = f.clean; G.focus.strokes = f.strokes; }
    G.boss.lift = -FALL;
    G.boss.bind(add, api.boss);
    T.add = add; G.bricks = T.old.concat(add);
    Tower.ready(G); T.phase = 'sink';
    api.serve(); G.state = 'serve';
    if (T.floors[T.n].rule === 'sun') G.tune();
    api.sfx('chain'); api.shake(6);
  }
  function sinking(T, dt) {
    const { G } = T, u = Math.min(1, T.t / SINK_T), w = u * u * u * (u * (6 * u - 15) + 10), was = T.away;
    T.away = FALL * w; T.off = T.away - FALL;
    const v = (T.away - was) / dt;
    for (const k of T.add) if (k.alive && !k.mini) { k.oy = T.off; k.ov = v; k.dirty = true; if (k.pz?.mt != null && !AK.Puzzle.running(G, k)) k.y = k.by + k.oy; }
    G.boss.lift = T.off;
    for (const k of T.old) if (k.alive) {
      k.oy = T.away; k.ov = v; k.dirty = true;
      if (k.by + T.away > (AK.Water.on ? AK.Water.shoreAt(k.x) : 900) - 6) api.eat(k);
    }
    if (Math.random() < dt * 26 * (1 - Math.abs(2 * u - 1))) { const x = G.L + Math.random() * (G.R - G.L); api.puff(x, G.paddle.y - 10, [0.8, 0.9, 1], 18 + 22 * Math.random(), 0.6, 2); }
    G.shake = Math.max(G.shake, 3 * (1 - Math.abs(2 * u - 1)));
    if (u < 1) return;
    for (const k of T.add) if (!k.mini) { k.oy = k.ov = 0; k.dirty = true; k.vy = 0; }
    G.bricks = G.bricks.filter(k => !T.old.includes(k)); T.old = null; T.add = null; T.off = 0; T.away = 0;
    G.boss.lift = 0; T.phase = 'play'; T.t = 0;
    if (G.focus) G.focus.gridDirty = true;
    api.slam(360); api.sfx('ring', 0, 0, true);
    Tower.banner(G);
  }

  Tower.step = (G, dt) => {
    const T = G.tower;
    T.t += dt;
    const m = T.m, play = G.state === 'play' && T.phase === 'play' && m.bs.born && !m.bs.dying;
    m.awake = T.phase === 'play'; m.mute = T.phase !== 'play';
    T.clock += (T.n + (T.phase === 'won' || T.phase === 'bell' ? 1 : 0) - T.clock) * ease(dt, 1.6);
    if (T.phase === 'play') {
      T.rule.step(T, dt, play); G.powerups.length = 0;
      if (T.greet && T.t > T.greet) { T.greet = 0; Tower.banner(G); } // после названия уровня — чей это этаж
      // застрял — подсказать подробнее: сначала словами, потом и местом (tower-draw.js hint)
      const now = T.rule.done(T)[0] + T.gems.length + (T.egg ? 0.5 : 0);
      if (now !== T.was) { T.was = now; T.stuck = 0; } else if (play) {
        const s0 = T.stuck; T.stuck += dt;
        if (Math.floor(s0 / HELP_T) < Math.floor(T.stuck / HELP_T)) say(G, 'HINT', T.rule.help(T), 4.5);
      }
    } else if (T.phase === 'sink') sinking(T, dt);
    else if (T.phase === 'won') {
      T.hangs?.forEach(h => AK.Ropes.step(h, dt, api)); // верёвка догорает и качается
      if (T.night > 0) T.night *= 1 - ease(dt, 5);
      if (T.t > WON_T) { if (T.n < T.floors.length - 1) sink(T); else { T.phase = 'bell'; T.t = 0; T.toll = 0; say(G, 'MIDNIGHT!', 'The clock strikes twelve', 3); } }
    } else if (T.phase === 'bell') {
      while (T.toll < 12 && T.t > T.toll * 0.3) {
        api.sfx('ring', T.toll % 4, (T.toll % 3 - 1) * 0.5, true); T.toll++;
        const a = (T.toll / 12) * TAU - Math.PI / 2, x = 360 + Math.cos(a) * 214, y = 330 + Math.sin(a) * 214;
        api.sparks(x, y, 18, GOLD, 300); api.wave(x, y, 70);
      }
      if (T.t > FINALE_T) T.phase = 'done';
    }
    if (G.focus?.gem && !G.focus.gem.alive && !T.gems.includes(T.n)) T.gems.push(T.n);
  };

  // Мяч ударил живую часть игрушки или особый кирпич. true — здесь всё сделано, обычного урона не надо
  Tower.hit = (G, k, b, x, y) => {
    const T = G.tower;
    if (T.phase !== 'play') return true;
    if (k.mini && !T.m.bs.born) return true;
    k.flash = 1;
    const done = T.rule.hit(T, k, b, x, y);
    if (done) G.combo++;
    return done;
  };
  // Пока этаж едет или игрушка разваливается, ни подавать, ни целиться нельзя, а упущенный мяч не в счёт
  Tower.busy = G => !!G.tower && G.tower.phase === 'sink';
  Tower.spare = G => !!G.tower && G.tower.phase !== 'play';
  Tower.left = G => (G.tower.phase === 'done' ? 0 : G.tower.floors.length - G.tower.n);
  Tower.gemsOf = G => { const n = G.tower.floors.filter(f => f.parts.some(p => p.star)).length; return [G.tower.gems.length, n]; };
  Tower.want = G => { const T = G.tower; return T && T.phase === 'play' && T.m.bs.born ? T.rule.marks(T).filter(k => k && k.alive !== false) : []; };
  Tower.stand = G => { const T = G.tower; return T && T.phase === 'play' && T.rule.stand ? T.rule.stand(T) : []; };
  Tower.done = G => G.tower.rule.done(G.tower);
  // На сколько пикселей виден луч прицела: в темноте — недалеко, и с каждым ударом по фонарю всё ближе
  Tower.reach = G => { const n = G.tower?.night || 0; return n > 0.02 ? lerp(1100, 260 - 55 * G.tower.round, n) : Infinity; };

  Tower.RULES = RULES;
})(window.AK);
