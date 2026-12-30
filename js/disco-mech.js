'use strict';
// Музыкальная шкатулка внутри зеркального шара (правила — disco.js, остальные шейдеры — disco-gl.js): шестерни, пружина, большое колесо
// с выломанными зубьями, ключ и свет, который бьёт из шара через выбитые зеркала.
//
// Шкатулка хитрая: внутри неё пространство сжимается к середине. Все шестерни в ней одинаковые, стоят ровной сеткой и сцеплены зубьями,
// но сетка эта — в координатах (логарифм расстояния до середины, угол). Поэтому снаружи видно, как колёса, одно меньше другого, уходят
// по спирали в глубину без конца, и каждое перекошено туда же. Точке экрана достаточно узнать свою клетку: колёс бесконечно много, а
// стоит это двух чтений картинки на слой. Лампа горит в самой глубине, свет её в этих координатах идёт просто слева направо.
//
// Колёса восьми рисунков один раз при загрузке рисует FS_COGS: наклон поверхности, впадины, где металл.
(function (AK) {
  const D = AK.Disco, { R, BELTS, ROWS, RING } = D;
  const f1 = v => (Number.isInteger(v) ? v + '.0' : String(+v.toFixed(5)));
  const TEETH = 20, CELL = 256;                    // зубьев у колеса; точек в клетке картинки
  const M = AK.DiscoMech = { CELL, COLS: 4, LINES: 2, MAP: [320, 160] };

  // ---------- Восемь колёс ----------
  M.FS_COGS = `#version 300 es
  precision highp float;
  in vec2 v_uv; out vec4 o;
  // Всегда 5. Видеокарта Windows разворачивает петли с известной длиной: 9 проб × 5 × 5 колёс подряд она собирала бы 15 секунд
  uniform int u_five;
  const float PI = 3.14159265, TAU = 6.2831853;
  vec2 around(int i) { return i == 0 ? vec2(0.0) : i == 1 ? vec2(1.0, 0.0) : i == 2 ? vec2(-1.0, 0.0) : i == 3 ? vec2(0.0, 1.0) : vec2(0.0, -1.0); }
  float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
  // Диск и зубья: к концу уже, кончик скруглён
  float teeth(vec2 p) {
    float r = length(p), s = TAU / ${f1(TEETH)}, a = mod(atan(p.y, p.x) + s * 0.5, s) - s * 0.5;
    vec2 q = r * vec2(cos(a), sin(a)); float u = clamp((q.x - 0.44) / 0.105, 0.0, 1.0), wide = mix(0.049, 0.026, u * (0.65 + 0.35 * u));
    vec2 d = vec2(q.x - 0.533, abs(q.y) - wide + 0.012);
    float tooth = min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - 0.012;
    return smin(r - 0.441, tooth, 0.022);
  }
  vec2 turn(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x + s * p.y, c * p.y - s * p.x); }
  // ближайшая из n спиц — вдоль оси x
  vec2 fold(vec2 p, float n) { float a = atan(p.y, p.x), s = TAU / n; return length(p) * vec2(cos(mod(a + s * 0.5, s) - s * 0.5), sin(mod(a + s * 0.5, s) - s * 0.5)); }
  float ringcut(vec2 p, float r0, float r1) { float r = length(p); return max(r - r1, r0 - r); }
  // Что вырезано из диска: < 0 — дырка
  float cutout(vec2 p, int k) {
    float r = length(p); vec2 q;
    if (k == 0) { q = fold(p, 5.0); return max(ringcut(p, 0.145, 0.345), 0.032 + 0.030 * (0.4 - r) - abs(q.y)); }
    if (k == 1) { q = fold(p, 6.0); return length(q - vec2(0.255, 0.0)) - 0.088; }
    if (k == 2) { q = fold(turn(p, 5.0 * (r - 0.25)), 4.0); return max(ringcut(p, 0.140, 0.348), 0.036 - abs(q.y)); }
    if (k == 3) { q = fold(p, 8.0); return max(ringcut(p, 0.165, 0.340), 0.019 - abs(q.y)); }
    if (k == 4) { q = fold(turn(p, PI / 3.0), 3.0); return max(length(q - vec2(0.218, 0.0)) - 0.130, 0.120 - r); }
    if (k == 5) { q = fold(turn(p, -7.0 * (r - 0.25)), 5.0); return max(ringcut(p, 0.120, 0.348), 0.028 + 0.05 * smoothstep(0.24, 0.12, r) - abs(q.y)); }
    if (k == 6) { q = fold(p, 12.0); return min(length(q - vec2(0.300, 0.0)) - 0.031, length(fold(turn(p, PI / 6.0), 6.0) - vec2(0.195, 0.0)) - 0.040); }
    q = fold(p, 4.0); return max(ringcut(p, 0.170, 0.345), 0.055 - abs(q.y) + 0.10 * (r - 0.17));
  }
  float body(vec2 p, int k) { return max(teeth(p), -cutout(p, k)); }
  float dist(vec2 p, int k) { // настоящее расстояние до края
    float d = 0.0, h = 0.0015; vec2 g = vec2(0.0);
    for (int i = 0; i < u_five; i++) { vec2 e = around(i); float b = body(p + e * h, k); if (i == 0) d = b; g += e * b; }
    return d / max(length(g) / (2.0 * h), 0.6);
  }
  float rise(vec2 p, float d, int k) { // высота; d — расстояние до края
    float r = length(p), h = 1.0 - pow(1.0 - clamp(-d / 0.020, 0.0, 1.0), 2.2);
    h += 0.55 * smoothstep(0.350, 0.364, r);                                         // обод толще спиц
    h -= 0.70 * exp(-pow((r - 0.400) / 0.0065, 2.0));                                // канавка на нём
    h += 0.9 * (1.0 - smoothstep(0.088, 0.104, r));                                  // ступица
    h -= 1.5 * (1.0 - smoothstep(0.040, 0.052, r)) * smoothstep(0.0, 0.02, r) * 0.6; // гнездо под камень
    if (k == 6 || k == 1) h += 0.10 * sin(r * 300.0) * smoothstep(0.10, 0.12, r) * (1.0 - smoothstep(0.335, 0.350, r));
    return h;
  }
  void main() {
    vec2 c = v_uv * vec2(4.0, 2.0), id = floor(c); int k = int(id.x + id.y * 4.0);
    vec4 s = vec4(0.0);
    for (int i = 0; i < u_five * 2 - 1; i++) { // сглажено
      vec2 p = (fract(c) + (vec2(i % 3, i / 3) - 1.0) / ${f1(3 * CELL)} - 0.5) * 1.2; float e = 0.0022;
      float d = 0.0; vec2 g = vec2(0.0);
      for (int j = 0; j < u_five; j++) { vec2 w = around(j), u = p + w * e; float near = dist(u, k); if (j == 0) d = near; else g += w * rise(u, near, k); }
      g /= 2.0 * e;
      float a = 1.0 - smoothstep(-0.0015, 0.0015, d), r = length(p);
      vec3 n = normalize(vec3(-g * 0.0165, 1.0));
      float ao = 0.45 + 0.55 * smoothstep(0.0, 0.030, -d); ao *= 1.0 - 0.45 * exp(-pow((r - 0.112) / 0.012, 2.0)) - 0.35 * exp(-pow((r - 0.350) / 0.010, 2.0)) - 0.5 * exp(-pow((r - 0.400) / 0.007, 2.0));
      s += vec4(n.xy * a, ao * a, a);
    }
    s /= 9.0;
    o = s.a > 0.0 ? vec4(s.xy / s.a * 0.5 + 0.5, s.z / s.a, s.a) : vec4(0.5, 0.5, 0.45, 0.0);
  }`;

  // ---------- Механизм ----------
  // mech(q) — что видно в точке q (доли радиуса шара, y вверх): цвет и есть ли здесь что-нибудь
  const BODY = `
  uniform sampler2D u_cog;
  uniform vec4 u_me;  // поворот колёс; перекос пространства; на сколько оно затянуто вглубь; сила лампы
  uniform vec4 u_mr;  // большое колесо: где просвет, половина просвета, поворот; оболочка: 1 — цела, 0 — осыпалась
  uniform vec4 u_ms;  // пружина: сколько витков, 0…1 — лопается ещё один, дрожь, время
  uniform vec4 u_in;  // мяч внутри: x, y, сила, радиус
  uniform vec3 u_mo;  // свет зала
  uniform vec4 u_mc[4]; // прожекторы: цвет и с какой стороны, рад; 0 — нет
  const float INR = ${f1((RING - 25) / R)}, ROOT = ${f1((RING - 7) / R)}, OUTR = ${f1(RING / R)}, WHEEL = 40.0;
  const vec3 WARM = vec3(1.0, 0.66, 0.30);
  float mh(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
  struct Cog { vec4 t; vec2 l; float id; }; // наклон (x, y), впадины, металл; место на колесе (доли клетки); номер колеса
  Cog cogAt(vec2 g, vec2 l, vec2 mn, float run, float lod, float few) {
    float id = g.x * mn.y - g.y * mn.x, odd = mod(g.x + g.y, 2.0), a = odd < 0.5 ? run : ${f1(Math.PI / TEETH)} - run, c = cos(a), s = sin(a), k = floor(mh(id * 1.7 + mn.x) * 8.0);
    vec2 p = vec2(c * l.x + s * l.y, c * l.y - s * l.x);
    vec4 t = vec4(0.0, 0.0, 0.5, 0.0);
    if (max(abs(p.x), abs(p.y)) < 0.59 && mh(id * 3.1 + 7.0) >= few) {
      t = textureLod(u_cog, (vec2(mod(k, 4.0), floor(k / 4.0)) + p / 1.2 + 0.5) / vec2(4.0, 2.0), lod);
      t.xy = t.xy * 2.0 - 1.0; t.xy = vec2(c * t.x - s * t.y, c * t.y + s * t.x);
    }
    return Cog(t, l, id);
  }
  // Слой колёс. w — точка в сжатом пространстве, mn — как спираль замыкается в круг: столько клеток вдоль и поперёк за полный оборот
  Cog cogs(vec2 w, vec2 mn, float run, float lod, float few) {
    float q = length(mn), s = ${f1(Math.PI * 2)} / q; vec2 d = mn.yx / q, c = vec2(dot(w, d), dot(w, vec2(-d.y, d.x))) / s, g = floor(c + 0.5), l = c - g;
    vec2 o = abs(l.x) > abs(l.y) ? vec2(sign(l.x), 0.0) : vec2(0.0, sign(l.y));
    Cog a = cogAt(g, l, mn, run, lod, few), b = cogAt(g + o, l - o, mn, run, lod, few); // зуб соседа заходит в мою клетку
    if (b.t.a > a.t.a) a = b;
    a.t.xy = vec2(d.x * a.t.x - d.y * a.t.y, d.x * a.t.y + d.y * a.t.x); a.l = vec2(d.x * a.l.x - d.y * a.l.y, d.x * a.l.y + d.y * a.l.x);
    return a;
  }
  float cogLod(float r, vec2 mn, float px) { return clamp(log2(${f1(CELL / 1.2)} * length(mn) / (${f1(Math.PI * 2)} * max(r, 0.002) * px)), 0.0, 5.0); }`;
  M.GLSL = BODY + `
  // Зал в полированном металле: окна по бокам, темнота сверху, вода снизу — и прожекторы своими цветами
  vec3 shine(vec3 r) {
    float side = smoothstep(0.26, 0.50, abs(r.x)) * (1.0 - smoothstep(0.74, 0.95, abs(r.x))), low = smoothstep(-0.15, -0.75, r.y), top = smoothstep(0.30, 0.55, r.y) * (1.0 - smoothstep(0.70, 0.95, r.y));
    return u_mo * (0.12 + 1.9 * side + 0.5 * low + 1.1 * top);
  }
  // Металл. n — наклон, grain — вдоль чего он шлифован, l — откуда светит лампа, k — её сила здесь, v — откуда смотрим
  vec3 metal(vec3 base, vec3 n, vec2 grain, vec3 l, vec3 v, float k, float ao, float gloss) {
    vec3 h = normalize(l + v), r = reflect(-v, n);
    float t = dot(h.xy - n.xy * 0.75, grain), silk = exp(-t * t * 34.0), nh = max(dot(n, h), 0.0), nl = max(dot(n, l), 0.0);
    vec3 c = base * WARM * k * (0.20 * nl + 0.95 * pow(nh, 7.0) * (0.14 + 0.86 * silk) + 1.9 * pow(nh, 70.0) * gloss);
    c += base * shine(r) * (0.35 + 0.65 * gloss);
    for (int i = 0; i < 4; i++) { // цветные прожекторы: на шлифованном круге — «бабочкой»
      if (u_mc[i].r + u_mc[i].g + u_mc[i].b <= 0.0) break;
      h = normalize(vec3(cos(u_mc[i].w), sin(u_mc[i].w), 1.25) + v);
      t = dot(h.xy - n.xy * 0.75, grain); nh = max(dot(n, h), 0.0);
      c += base * u_mc[i].rgb * (0.55 * pow(nh, 14.0) * exp(-t * t * 60.0) + 1.2 * pow(nh, 90.0) * gloss);
    }
    return c * ao;
  }
  vec3 alloy(float id) { float h = mh(id * 5.3 + 2.0); return h < 0.46 ? vec3(1.0, 0.70, 0.27) : h < 0.70 ? vec3(1.0, 0.46, 0.26) : h < 0.88 ? vec3(0.78, 0.80, 0.84) : vec3(0.34, 0.48, 1.0); }
  vec3 cogTint(Cog g, vec3 n, vec2 lz, vec3 l, vec3 v, float k) {
    float r = length(g.l); vec2 d = normalize(lz + 1e-4);
    if (r < 0.050) { // камень на оси
      vec2 e = g.l / 0.050; float hi = exp(-dot(e - vec2(-0.32, 0.34), e - vec2(-0.32, 0.34)) * 16.0), in1 = max(0.0, dot(lz / 0.050, -l.xy));
      return vec3(0.62, 0.015, 0.05) * (0.10 + k * (0.12 + 0.9 * (1.0 - in1) * dot(e, e))) + vec3(1.0, 0.55, 0.5) * hi * 0.55;
    }
    return metal(alloy(g.id), n, vec2(-d.y, d.x), l, v, k * (1.0 + 1.5 * dot(lz, l.xy)), g.t.z, 0.8);
  }
  vec4 mech(vec2 q, float px) {
    float r = max(length(q), 1e-3), th = atan(q.y, q.x);
    vec2 e = q / r, f = vec2(-e.y, e.x);             // от середины и поперёк
    vec2 w = vec2(log(r), th); w.x += u_me.z; w.y += u_me.y * (w.x + 0.45);
    float lamp = u_me.w * (0.16 + 0.19 * u_mr.w + 0.155 / (r * r + 0.075)); // свет лампы слабеет к краю; под скорлупой он отражается от зеркал и ярче
    vec3 l = normalize(vec3(-e * 0.86, 0.58)), v = normalize(vec3(-q * 0.55, 1.0));
    vec2 to = q - u_in.xy; float hot = u_in.z * exp(-dot(to, to) * 26.0);
    // дно: тёмная доска с гравировкой волнами
    float wave = sin(w.x * 46.0 + 1.6 * sin(w.y * 12.0)); vec3 c = vec3(0.042, 0.026, 0.017) * (0.35 + 0.65 * wave * wave) * lamp + u_mo * 0.010;
    // два слоя колёс: глубокий — крупнее, темнее и чуть не в фокусе
    const vec2 A = vec2(5.0, 3.0), B = vec2(7.0, 5.0);
    float la = cogLod(r, A, px), lb = cogLod(r, B, px);
    vec2 wa0 = w + vec2(0.37, 1.1);
    Cog a = cogs(wa0, A, -u_me.x * 0.6, la + 0.8, 0.0), b = cogs(w, B, u_me.x, lb, 0.18);
    float sa = cogs(wa0 - vec2(0.11, 0.0), A, -u_me.x * 0.6, la + 2.4, 0.0).t.a, sb = 0.55 * cogs(w - vec2(0.10, 0.0), B, u_me.x, lb + 1.2, 0.18).t.a + 0.45 * cogs(w - vec2(0.22, 0.0), B, u_me.x, lb + 2.6, 0.18).t.a;
    c *= 1.0 - 0.8 * sa;
    vec3 n = normalize(vec3(e * a.t.x + f * a.t.y, sqrt(max(0.05, 1.0 - dot(a.t.xy, a.t.xy)))));
    c = mix(c, cogTint(a, n, e * a.l.x + f * a.l.y, l, v, lamp * 0.42) * vec3(0.62, 0.50, 0.46), a.t.a);
    c *= 1.0 - 0.80 * sb;
    // свет в пыли между колёсами: полосами от середины
    float open = 0.0; for (int i = 1; i <= 3; i++) open += 1.0 - cogs(w - vec2(0.20 * float(i), 0.0), B, u_me.x, lb + 2.2, 0.18).t.a;
    c += WARM * WARM * lamp * open * open * 0.020;
    n = normalize(vec3(e * b.t.x + f * b.t.y, sqrt(max(0.05, 1.0 - dot(b.t.xy, b.t.xy)))));
    c = mix(c, cogTint(b, n, e * b.l.x + f * b.l.y, l, v, lamp + 5.0 * hot), b.t.a);
    c += vec3(1.0, 0.6, 0.3) * hot * 0.30 + WARM * WARM * u_me.w * u_mr.w * 0.07;
    // лампа в глубине
    c += (vec3(1.0, 0.80, 0.50) * exp(-r * 34.0) * 2.6 + WARM * WARM * exp(-r * 10.0) * 0.55) * u_me.w;
    // пружина: синяя сталь; витки снаружи внутрь, лопнувший раскручивается и тает
    for (int i = 0; i < 2; i++) {
      float gone = i == 0 ? 0.0 : u_ms.y; if (i == 1 && (gone <= 0.0 || gone >= 1.0)) break;
      float rs = r / (1.0 + 1.9 * gone * gone) + 0.006 * u_ms.z * sin(th * 5.0 + u_ms.w * 40.0), pitch = 0.064, tn = fract(th / ${f1(Math.PI * 2)} + u_ms.w * 0.03 + gone * 1.4), x = (rs - 0.125) / pitch - tn, k = floor(x + 0.5), d = (x - k) * pitch, s = k + tn, wide = 0.0105 * (1.0 - 0.4 * gone);
      float in0 = i == 0 ? smoothstep(0.0, 0.03, s) * smoothstep(0.0, 0.03, u_ms.x - s) : smoothstep(0.0, 0.03, s - u_ms.x) * smoothstep(0.0, 0.03, u_ms.x + 1.0 - s) * (1.0 - gone);
      float aa = 1.2 / px, al = (1.0 - smoothstep(wide - aa, wide + aa, abs(d))) * in0, u = clamp(d / wide, -1.0, 1.0);
      c *= 1.0 - 0.72 * in0 * (1.0 - smoothstep(wide * 0.6, wide * 3.2, abs(d - 0.012)));
      // лента стоит на ребре: сверху видно узкую полированную кромку, внутренний бок — против лампы
      vec3 m = normalize(vec3(e * sign(u) * smoothstep(0.35, 1.0, abs(u)) * 1.3, 1.0));
      vec3 steel = vec3(0.05, 0.13, 0.55) * (0.35 + shine(reflect(-v, m)) * 2.4) + vec3(0.35, 0.55, 1.0) * pow(max(0.0, sin(th * 2.0 + 0.9 + r * 9.0)), 10.0) * 0.55 * (1.0 - abs(u)) + WARM * smoothstep(-0.25, -0.95, u) * 1.5 * u_me.w + vec3(1.0, 0.5, 0.2) * gone * 1.2;
      c = mix(c, steel, al);
    }
    // мяч: светится сам
    if (u_in.z > 0.0) { float d = length(to) / max(u_in.w, 1e-3); c = mix(c, mix(vec3(1.0, 0.62, 0.28), vec3(1.0, 0.95, 0.85), smoothstep(0.9, 0.1, d)) * 1.5, (1.0 - smoothstep(0.86, 1.06, d)) * min(1.0, u_in.z * 3.0)); }
    // большое колесо: полированная сталь, по краю зубья, в ободе прорези, как на диске шкатулки; кусок обода выломан
    float part = mod(th - u_mr.x + PI, TAU) - PI, near = abs(part), jag = 0.035 * (hn1(vec2(r * 60.0, 3.0 * sign(part))) - 0.5), gap = near - u_mr.y - jag; // > 0 — обод на месте
    float wa = th - u_mr.z, step1 = TAU / WHEEL, la1 = (mod(wa + step1 * 0.5, step1) - step1 * 0.5) * r, up = clamp((r - ROOT) / (OUTR - ROOT), 0.0, 1.0), aa = 1.2 / px;
    float tooth = min(mix(0.040, 0.021, up) - abs(la1), OUTR - r), rim = max(ROOT - r, tooth), dr = min(min(rim, r - INR), gap * r), on = smoothstep(-aa, aa, dr), here = smoothstep(-0.06, 0.02, gap);
    c *= 1.0 - here * 0.70 * (1.0 - smoothstep(0.0, 0.050, INR - r)) * step(r, INR);
    c *= 1.0 - here * 0.85 * (1.0 - smoothstep(0.0, 0.110, r - ROOT)) * step(INR, r);
    if (on > 0.0) {
      float bev = 1.0 - smoothstep(0.0, 0.015, dr), broken = step(gap * r, min(rim, r - INR)), inner = step(r - INR, rim), flank = step(ROOT, r) * step(tooth, OUTR - r - 1e-4);
      vec2 tilt = broken > 0.5 ? -f * sign(part) : inner > 0.5 ? -e : flank > 0.5 ? f * sign(la1) : e;
      vec3 m = normalize(vec3(tilt * bev * 1.1, 1.0));
      float groove = exp(-pow((r - ROOT + 0.010) / 0.0035, 2.0)) + exp(-pow((r - INR - 0.012) / 0.0035, 2.0));
      vec3 st = metal(vec3(0.50, 0.53, 0.60), m, f, l, v, u_me.w * 1.1, (0.6 + 0.4 * smoothstep(0.0, 0.02, dr)) * (1.0 - 0.6 * groove), 1.0) + vec3(0.020, 0.024, 0.032) + WARM * (1.0 - smoothstep(0.0, 0.016, r - INR)) * 0.55 * u_me.w;
      // прорези: сквозь них видна лампа
      float lane = (r - INR - 0.017) / 0.0245, row = floor(lane), n0 = 96.0, col = floor(wa / TAU * n0), cut = step(0.0, row) * step(row, 2.0) * step(0.60, mh(mod(col, n0) * 1.7 + row * 37.0));
      vec2 s = vec2((fract(wa / TAU * n0) - 0.5) * TAU / n0 * r, (fract(lane) - 0.5) * 0.0245); float ho = max(abs(s.x) - 0.006, 0.0); ho = length(vec2(ho, s.y)) - 0.0068;
      float hole = cut * smoothstep(0.012, 0.03, gap * r);
      st *= 1.0 - 0.7 * hole * (1.0 - smoothstep(0.0, 0.006, ho));
      st = mix(st, vec3(1.0, 0.60, 0.22) * (0.10 + 1.15 * u_me.w), hole * (1.0 - smoothstep(-aa, aa, ho)));
      c = mix(c, st, on);
    }
    c = pow(c, vec3(0.74)) * 1.12;                   // в игре свет складывается без поправки на глаз: тени здесь поднимаем сами
    float shell = u_mr.w, edge = mix(max(on, 1.0 - smoothstep(INR - aa, INR + aa, r)), 1.0, smoothstep(0.0, 1.0, shell * 1.35 - max(0.0, r - INR) * 1.3));
    return vec4(c, edge);
  }`;

  // ---------- Ключ ----------
  // Заводной ключ-бабочка: лучи через настоящую форму, поэтому он честно поворачивается и блестит. Мерки — px поля, y вверх, ось — y
  M.KEY = { W: 40, H: 46 };
  M.FS_KEY = (lib, hall, room) => `#version 300 es
  precision highp float;
  in vec2 v_q; out vec4 o;
  uniform vec4 u_at, u_k; // u_at — см. VS_QUAD; u_k: поворот вокруг оси, наклон в плоскости экрана, сколько px поля в одной мерке, видимость
  uniform float u_px;     // мерок в точке экрана
  ${lib}${hall}${room}
  float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
  // Два выпуклых уха-кольца с проточкой по кругу на стержне, внизу — квадратное гнездо под ось
  float key(vec3 p) {
    vec2 e = vec2(abs(p.x) - 15.2, p.y - 9.5); e = vec2(0.90 * e.x + 0.44 * e.y, -0.44 * e.x + 0.90 * e.y);
    float z = abs(p.z), rim = length(e * vec2(0.88, 1.10)) - 10.6, bow = (length(vec2(rim, z * 1.75)) - 4.4) * 0.72;
    bow = max(bow, 0.9 - length(vec2(rim - 0.6, z - 2.7)));
    vec2 c = vec2(length(p.xz), p.y);
    float stem = max(c.x - 2.7 - 0.5 * cos(p.y * 1.9), abs(p.y + 9.0) - 13.0) * 0.8, neck = length((p - vec3(0.0, 4.5, 0.0)) * vec3(1.0, 0.75, 1.0)) - 4.6;
    float band = length(vec2(c.x - 3.4, abs(p.y + 8.0) - 3.6)) - 1.5, box = max(max(abs(p.x), abs(p.z)) - 3.7, abs(p.y + 21.5) - 4.0) - 1.1;
    return min(smin(bow, neck, 3.4), min(smin(stem, band, 1.0), box));
  }
  void main() {
    vec2 p = v_q * u_at.zw / u_k.z; float cz = cos(u_k.y), sz = sin(u_k.y), cy = cos(u_k.x), sy = sin(u_k.x);
    p = vec2(cz * p.x - sz * p.y, sz * p.x + cz * p.y);
    vec3 a = vec3(p, 40.0); float t = 0.0, d = 1.0, close = 1e3; bool hit = false;
    #define AT(q) key(vec3(cy * (q).x - sy * (q).z, (q).y, sy * (q).x + cy * (q).z))
    for (int i = 0; i < 40; i++) { vec3 q = a - vec3(0.0, 0.0, t); d = AT(q); close = min(close, d); if (d < 0.05) { hit = true; break; } t += d * 0.85; if (t > 80.0) break; }
    float al = hit ? 1.0 : 1.0 - smoothstep(0.0, 1.2 * u_px, close); // край сглажен тем, насколько близко прошёл луч
    al *= u_k.w; if (al <= 0.003) discard;
    vec3 q = a - vec3(0.0, 0.0, min(t, 46.0)); vec2 e = vec2(0.12, -0.12);
    vec3 n = normalize(e.xyy * AT(q + e.xyy) + e.yyx * AT(q + e.yyx) + e.yxy * AT(q + e.yxy) + e.xxx * AT(q + e.xxx));
    n = normalize(vec3(cz * n.x + sz * n.y, -sz * n.x + cz * n.y, max(n.z, 0.02)));
    vec3 pt = vec3((u_at.x - C.x) / 100.0, (C.y - u_at.y) / 100.0, 0.6) + vec3(v_q * u_at.zw, 0.0) / 100.0, V = normalize(pt - vec3(0.0, 0.0, EYE)), r = reflect(V, n);
    vec3 brass = vec3(1.0, 0.66, 0.25);
    float fres = pow(1.0 - max(-dot(V, n), 0.0), 4.0), soft = max(dot(n, normalize(vec3(-0.45, 0.75, 0.62))), 0.0);
    // латунь отражает зал: светлый потолок, тёмную кромку карниза, тёплый низ — на выпуклом металле это полосы
    vec3 L = u_csea * 0.45 + u_clamp * 0.55 + u_cball * 0.6;
    float y = r.y + 0.10 * r.x, sky = smoothstep(0.02, 0.42, y) * (1.0 - 0.75 * smoothstep(0.50, 0.60, y) * (1.0 - smoothstep(0.72, 0.84, y))), low = smoothstep(-0.05, -0.75, y);
    vec3 c = (room(pt, r, 4.0) * 0.9 + L * (0.03 + 1.05 * sky + 0.30 * low)) * mix(brass, vec3(1.0), 0.25 * sky + 0.75 * fres) + min(glints(pt, r, 7.0), vec3(1.2)) * mix(brass, vec3(1.0), 0.3) * 0.35;
    vec3 to = -pt; float near = 1.0 / (0.6 + dot(to, to) * 0.35); // отсвет шара
    c += brass * (0.012 + u_cball * 0.22 * near * max(dot(n, normalize(to + vec3(0.0, 0.0, 0.5))), 0.0));
    c += vec3(1.0, 0.93, 0.80) * (pow(soft, 90.0) * 1.1 + 0.10 * pow(soft, 8.0)) * (0.25 + 0.75 * min(1.0, dot(L, vec3(0.7))));
    float occ = clamp(AT(q + 2.5 * vec3(cz * n.x - sz * n.y, sz * n.x + cz * n.y, n.z)) / 2.5, 0.0, 1.0); c *= 0.35 + 0.65 * occ;
    o = vec4(c * al, al);
  }`;

  // ---------- Свет изнутри ----------
  // Волшебный фонарь: свет ложится на стены шестернями, зубья видны. Они редкие, между ними темно. w — куда от середины шара
  M.SLIDE = `
  uniform sampler2D u_cog; uniform float u_run;
  float sl(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
  float slide(vec3 w) {
    const vec2 mn = vec2(15.0, 11.0); const float q = ${f1(Math.hypot(15, 11))}, s = ${f1(Math.PI * 2)} / q;
    float tl = w.y / max(length(w.xz), 0.08); // развёртка Меркатора: круг на ней остаётся кругом
    vec2 d = mn.yx / q, m = vec2(sign(tl) * log(abs(tl) + sqrt(tl * tl + 1.0)) + 0.3, atan(w.x, w.z) - u_run * 0.05), c = vec2(dot(m, d), dot(m, vec2(-d.y, d.x))) / s, g = floor(c + 0.5), l = c - g;
    float id = mod(g.x * mn.y - g.y * mn.x + 200.0 * dot(mn, mn), dot(mn, mn));
    if (sl(id * 2.3 + 1.0) < 0.45) return 0.0;
    float a = u_run * (mod(g.x + g.y, 2.0) < 0.5 ? 0.9 : -0.9) + id, k = floor(sl(id * 4.7) * 8.0), z = 0.80 + 0.2 * sl(id * 6.1); vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * l / z;
    if (max(abs(p.x), abs(p.y)) > 0.59) return 0.0;
    return textureLod(u_cog, (vec2(mod(k, 4.0), floor(k / 4.0)) + p / 1.2 + 0.5) / vec2(4.0, 2.0), 1.5).a * (0.7 + 0.6 * sl(id * 9.1));
  }`;
  // Куда лампа светит: карта направлений от середины шара (вдоль — поворот вокруг оси, вниз — от макушки). Светло там, где зеркало
  // выбито. Половина силы света: r — сами пятна с тенями зубьев, g — луч, что виден в воздухе, b — сколько света собрано в шестерни
  M.FS_MAP = `#version 300 es
  precision highp float;
  in vec2 v_uv; out vec4 o;
  uniform sampler2D u_st; uniform float u_phi;
  uniform vec4 u_lm; // оболочка на месте 0…1, просвет большого колеса: где (рад, y вверх) и половина; 0…1 — насколько свет уже собрался в шестерни (мало дыр — просто пятна с тенями зубьев)
  const float PI = 3.14159265, TAU = 6.2831853;
  const float ROWN[${BELTS}] = float[${BELTS}](${ROWS.map(q => f1(q.n)).join(', ')});
  float hh1(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float hn1(vec2 p) { vec2 i = floor(p), f = fract(p); return mix(mix(hh1(i), hh1(i + vec2(1, 0)), f.x), mix(hh1(i + vec2(0, 1)), hh1(i + vec2(1, 1)), f.x), f.y); }
  ${BODY}
  float hole(vec2 c, int b) { // c — место в поясе; мягкие края: лампа — не точка
    if (b < 0 || b >= ${BELTS}) return 0.0;
    float n = ROWN[b]; vec4 s = texelFetch(u_st, ivec2(int(mod(c.x, n)), b), 0);
    return s.r < 0.1 ? s.b : s.r < 0.75 ? 0.05 : 0.0;
  }
  void main() {
    float lon = v_uv.x * TAU, lat = (0.5 - v_uv.y) * PI, bc = v_uv.y * ${f1(BELTS)}, open = 0.0;
    for (int i = 0; i < 9; i++) {
      float y = bc + (float(i / 3) - 1.0) * 0.10; int b = int(floor(y)); float n = b >= 0 && b < ${BELTS} ? ROWN[b] : 1.0;
      open += hole(vec2(floor(fract((lon + (float(i % 3) - 1.0) * 0.022 / max(cos(lat), 0.15) - u_phi) / TAU) * n), 0.0), b) / 9.0;
    }
    float tl = tan(clamp(lat, -1.45, 1.45)); vec2 w = vec2(sign(tl) * log(abs(tl) + sqrt(tl * tl + 1.0)) + 0.3, lon); // развёртка Меркатора: круг на ней остаётся кругом
    float shade = cogs(w, vec2(9.0, 5.0), u_me.x * 0.7, 0.0, 0.12).t.a;
    float air = open * (1.0 - 0.6 * shade), gears = open * 1.6 * u_lm.w; open *= mix(1.0 - 0.9 * shade, 0.10, u_lm.w);
    if (u_lm.x < 1.0) { // осталось большое колесо: свет бьёт через выломанные зубья
      vec3 d = vec3(cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon));
      float a = abs(mod(atan(d.y, d.x) - u_lm.y + PI, TAU) - PI), beam = 1.0 - smoothstep(u_lm.z * 0.55, u_lm.z + 0.12, a);
      open = mix(0.03 + 0.8 * beam, open, u_lm.x); gears = mix(1.7 - 1.1 * beam, gears, u_lm.x); air = mix(beam + 0.16 * (1.0 - shade), air, u_lm.x);
    }
    o = vec4(open, air, gears, 2.0) * 0.5;
  }`;
})(window.AK);
