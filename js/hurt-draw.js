'use strict';
// По кирпичу видно, что с ним. Каменный от удара трескается: сперва расходятся трещины от места удара, а перед последним
// ударом он уже расколот — куски разошлись, один вылетел, и в проломе темно. Стальной не трескается никогда: это
// полированная плита с отражением неба и болтами. Раскол — тот же, по которому кирпич потом разлетится (shards.js).
(function (AK) {
  const { R, U } = AK;
  const D = {};
  const SHRINK = 0.93, SPREAD = 1.5, TWIST = 0.055, LEAP = 3.2; // зазор между кусками, px; поворот; на сколько они подскакивают от удара
  const CORE = 0.84;                                          // тёмная середина, что видна в щелях и в проломе
  const core = new Float32Array(64), raw = [0, 0, 0];
  // Стоит кирпич и не вспыхивает — рисунок тот же, что в прошлом кадре: повторяем готовый (R.play). look — что ещё в нём могло
  // измениться, числом
  function same(k, s, look, draw) {
    if (k.boss) return draw(); // тело босса гнётся каждый кадр (boss.js flex)
    const m = k.hurt || (k.hurt = { tp: R.tape(), ang: 0, s: 0, look: 0, col: null, x: 0, y: 0, hot: false }), hot = k.flash > 0;
    const fresh = hot || m.hot || m.ang !== k.ang || m.s !== s || m.look !== look || m.col !== k.color;
    if (fresh || m.tp.gi !== R.gi || !m.tp.nv) { m.ang = k.ang; m.s = s; m.look = look; m.col = k.color; m.x = k.x; m.y = k.y; m.hot = hot; }
    R.play(m.tp, fresh, draw, k.x - m.x, k.y - m.y);
  }
  // Куски расколотого кирпича; shard — рисует один кусок (draw.js), col — цвет кирпича
  D.pieces = (k, s, t, shard, col) => same(k, s, k.kind === 'crystal' ? t : k.frac.gone + (k.kind === 'phase' ? k.vis * 0.5 : 0), () => pieces(k, s, t, shard, col));
  function pieces(k, s, t, shard, col) {
    const c = Math.cos(k.ang), sn = Math.sin(k.ang), f = k.frac, n = Math.min(k.n, 32), hit = k.flash * k.flash;
    for (let i = 0; i < n * 2; i += 2) { core[i] = k.x + (k.world[i] - k.x) * CORE * s; core[i + 1] = k.y + (k.world[i + 1] - k.y) * CORE * s; }
    const l = 0.3 * col[0] + 0.5 * col[1] + 0.2 * col[2];
    for (let i = 0; i < 3; i++) raw[i] = 0.02 + 0.07 * col[i] + 0.06 * l;
    R.lit(R.gi ? 0.5 : 0); R.color(raw[0], raw[1], raw[2] + 0.012, 1);
    R.fan(core.subarray(0, n * 2), k.x, k.y);
    for (let i = 0; i < f.pieces.length; i++) {
      if (f.gone & (1 << i)) continue;
      const q = f.pieces[i], go = (SPREAD + LEAP * hit) / k.rad, rx = q.x * c - q.y * sn, ry = q.x * sn + q.y * c;
      const v = q.view || (q.view = { k, piece: q, mesh: null });
      shard(v, k.x + rx * (1 + go) * s, k.y + ry * (1 + go) * s, k.ang + q.tw * (TWIST + 0.12 * hit), SHRINK * s, 1, t);
    }
  }

  // Трещины на кирпиче, который ещё держится: вмятина от удара, от неё — широкие, дальше — уже; вдоль борта светлая кромка скола
  D.fissures = (k, s) => same(k, s, -1 - k.cracks.length - (k.kind === 'phase' ? k.vis * 0.5 : 0), () => fissures(k, s));
  function fissures(k, s) {
    const c = Math.cos(k.ang), sn = Math.sin(k.ang), wide = k.boss ? 2.2 : 3.8;
    for (const pass of [0, 1]) for (let j = 0; j < k.cracks.length; j++) {
      const p = k.cracks[j], n = p.length, w0 = Math.max(1.5, wide - 0.4 * j) * s;
      for (let i = 0; i + 3 < n; i += 2) {
        const x0 = k.x + (p[i] * c - p[i + 1] * sn) * s, y0 = k.y + (p[i] * sn + p[i + 1] * c) * s, x1 = k.x + (p[i + 2] * c - p[i + 3] * sn) * s, y1 = k.y + (p[i + 2] * sn + p[i + 3] * c) * s;
        const w = w0 * (0.75 + 0.35 * Math.sin(i * 1.9 + j * 2.3));
        if (!pass) { R.color(1, 1, 1, 0.34); R.line(x0 + 0.9 * s, y0 + 1.1 * s, x1 + 0.9 * s, y1 + 1.1 * s, w + 0.8); } else { R.color(0.015, 0.015, 0.04, 0.95); R.line(x0, y0, x1, y1, w); }
      }
      if (!p.hit?.x && !p.hit?.y || k.boss) continue;
      for (let i = 0; i < 4; i++) { // вмятина — рваная, из нескольких пятен
        const a = i * 1.9 + k.phase * 7, d = i ? 2.7 : 0, u = p.hit.x + d * Math.cos(a), v = p.hit.y + d * Math.sin(a) * 0.8, x = k.x + (u * c - v * sn) * s, y = k.y + (u * sn + v * c) * s, z = (i ? 2.1 : 3.3) * s;
        if (!pass) { R.color(1, 1, 1, 0.3); R.disc(x + 0.7 * s, y + 1.1 * s, z + 0.7 * s); } else { R.color(0.015, 0.015, 0.04, 0.95); R.disc(x, y, z); }
      }
    }
  }

  // ---------- Сталь ----------
  const COLS = 16;
  // Верх и низ выпуклого контура v (n вершин) на вертикали x
  const span = [0, 0];
  function cut(v, n, x) {
    let a = Infinity, b = -Infinity;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const x0 = v[j * 2], x1 = v[i * 2];
      if ((x0 < x && x1 < x) || (x0 > x && x1 > x)) continue;
      const u = Math.abs(x1 - x0) < 1e-4 ? 0 : (x - x0) / (x1 - x0), y = v[j * 2 + 1] + (v[i * 2 + 1] - v[j * 2 + 1]) * u;
      a = Math.min(a, y, u ? y : v[i * 2 + 1]); b = Math.max(b, y, u ? y : v[i * 2 + 1]);
    }
    span[0] = a; span[1] = b;
  }
  const plate = new Float32Array(64);
  const shade = (r, g, b, f) => R.color(r * f, g * f, b * f, 1), shade2 = (r, g, b, f) => R.color2(r * f, g * f, b * f, 1);
  // Полированная плита: в ней, как в зеркале, светлое небо до волнистого горизонта и тёмная вода под ним. Отражение стоит, как
  // стоит небо, даже если кирпич вертится. По углам — болты
  D.steel = (k, wi, s, t, f) => {
    const n = Math.min(k.n, 32), hit = k.flash;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = plate[i * 2] = U.lerp(k.x, wi[i * 2], 0.985), y = plate[i * 2 + 1] = U.lerp(k.y, wi[i * 2 + 1], 0.985);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const h = y1 - y0, sway = t * 0.5 + k.phase;
    // от удара по плите пробегает блик
    const at0 = U.lerp(x1 + 22, x0 - 22, hit), gleam = x => f * (1 + 0.1 * hit + (hit > 0 ? 0.9 * Math.exp(-(((x - at0) / 11) ** 2)) : 0));
    const line = x => U.lerp(y0, y1, 0.55) + h * (0.08 * Math.sin(x * 0.06 + sway) + 0.03 * Math.sin(x * 0.13 - sway * 1.7));
    let px = x0 + 0.05, pa, pb, pm, g = f;
    cut(plate, n, px); pa = span[0]; pb = span[1]; pm = U.clamp(line(px), pa, pb);
    for (let i = 1; i <= COLS; i++) {
      const x = i < COLS ? U.lerp(x0, x1, i / COLS) : x1 - 0.05;
      cut(plate, n, x); g = gleam((x + px) / 2);
      const a = span[0], b = span[1], m = U.clamp(line(x), a, b);
      shade(0.5, 0.6, 0.76, g); shade2(1.05, 1.1, 1.16, g); R.quadG(px, pa, x, a, x, m, px, pm);
      shade(0.17, 0.22, 0.33, g); shade2(0.68, 0.76, 0.88, g); R.quadG(px, pm, x, m, x, b, px, pb);
      px = x; pa = a; pb = b; pm = m;
    }
    const at = k.circle || n > 8 ? 0 : n;
    for (let i = 0; i < at; i++) {
      const x = U.lerp(k.x, wi[i * 2], 0.74), y = U.lerp(k.y, wi[i * 2 + 1], 0.7);
      R.color(0.03, 0.04, 0.08, 0.85); R.disc(x + 0.5, y + 0.8, 3 * s);
      shade(0.62, 0.68, 0.78, f); R.disc(x, y, 2.3 * s);
      R.color(1, 1, 1, 0.9); R.disc(x - 0.7 * s, y - 0.8 * s, 0.8 * s);
    }
  };

  AK.HurtDraw = D;
})(window.AK);
