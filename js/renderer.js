'use strict';
// WebGL2-рендерер: пакетная отрисовка треугольников (сплошные, мягкие спрайты, AA-диски, шаровое
// затенение), процедурный фон, глобальное освещение (gi.js), HDR-bloom в два уровня и финальный композит.
(function (AK) {
  const W = 720, H = 960;
  const R = { W, H, ok: false };
  const MAX_TOP = 12; // прожекторов, которые светят на верх кирпичей
  const TOP_H = 60;   // на сколько px лампы выше верха кирпичей
  const TOP_K = 0.7;  // доля света на верх: светлый кирпич не должен пересвечиваться до белого
  // Материалы кирпичей (FS_MAIN material): камень со сколами по краю, камень без сколов, металл
  const MAT_STONE = 100, MAT_SOLID = 300, MAT_METAL = 500;
  const STONE_N = 512, STONE_P = 256, STONE_CELLS = 9; // текстура камня: texel², px поля, граней на период
  const ROUND = "4.5"; // px: радиус скругления углов кирпича (не больше ширины фаски)
  const PILLOW = '4.5'; // px: ширина подушки у края

  const VS_MAIN = `#version 300 es
  layout(location=0) in vec2 a_pos;
  layout(location=1) in vec4 a_col;
  layout(location=2) in vec3 a_uv;
  layout(location=3) in vec4 a_lit;
  layout(location=4) in vec3 a_edge;
  uniform vec4 u_view;
  out vec4 v_col; out vec3 v_uv; out vec4 v_lit; out vec3 v_edge;
  void main() {
    v_col = a_col; v_uv = a_uv; v_lit = a_lit; v_edge = a_edge;
    gl_Position = vec4(a_pos * u_view.xy + u_view.zw, 0.0, 1.0);
  }`;

  const FS_MAIN = `#version 300 es
  precision highp float;
  in vec4 v_col; in vec3 v_uv; in vec4 v_lit; in vec3 v_edge;
  uniform sampler2D u_stone;
  uniform sampler2D u_light; uniform vec2 u_res; uniform vec3 u_amb; uniform float u_gi;
  // прожекторы для верха кирпичей: xy — источник (px поля со встряской), z — его радиус; xy — ось луча,
  // zw — косинусы внешнего и внутреннего края конуса; излучение
  uniform int u_ns; uniform vec3 u_sp[${MAX_TOP}]; uniform vec4 u_sd[${MAX_TOP}]; uniform vec3 u_sc[${MAX_TOP}];
  out vec4 o;
  float lum(vec3 c) { return dot(c, vec3(0.3, 0.5, 0.2)); }

  // ---- Материалы кирпичей: камень и металл ----
  // Вершина с материалом: uv.xy — точка в координатах кирпича (px; со сдвигом-сидом, чтобы кирпичи не были
  // одинаковыми), uv.z = MAT + d, где d — px до внешнего края (на фаске растёт от 0 до её ширины, на грани
  // постоянно). Узор привязан к кирпичу и вращается вместе с ним.
  float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec2 hash22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + 1.0), u.x), u.y);
  }
  float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; }
    return s;
  }
  float fbm3(vec2 p) {
    float s = 0.0, a = 0.55;
    for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.45; }
    return s;
  }
  // Край кирпича — подушка, как у обтёсанного камня: v_edge — px до своего ребра и до прямых соседних рёбер
  // (affine, интерполируются точно; 99 — угол тупой, его не скругляем). Из них — расстояние до края со
  // скруглёнными углами и направление внутрь (в px поля).
  vec3 edgeSd(float px) {
    float d = v_edge.x;
    vec2 gd = vec2(dFdx(d), -dFdy(d)) / px;
    vec3 r = vec3(d, gd);
    for (int k = 0; k < 2; k++) {
      float e = k == 0 ? v_edge.y : v_edge.z;
      if (e >= ${ROUND} || d >= ${ROUND}) continue;
      vec2 ge = vec2(dFdx(e), -dFdy(e)) / px;
      vec2 q = vec2(${ROUND} - d, ${ROUND} - max(e, -1.0));
      float sd = ${ROUND} - length(q);
      if (sd < r.x) r = vec3(sd, normalize(q.x * gd + q.y * ge + 1e-5));
    }
    return r;
  }
  vec4 material(float m) {
    float base = m < ${MAT_SOLID - 0.5} ? ${MAT_STONE}.0 : m < ${MAT_METAL - 0.5} ? ${MAT_SOLID}.0 : ${MAT_METAL}.0;
    bool metal = base > ${MAT_METAL - 1}.0;
    vec2 p = v_uv.xy, dx = dFdx(p), dy = dFdy(p);
    float px = max(length(dx), 1e-4);                     // px кирпича на пиксель экрана
    vec2 g;                                               // наклон поверхности в координатах кирпича
    float tone, hgt = 0.5;
    if (metal) {
      // металл: шлифовка вдоль кирпича, редкие царапины и мелкие вмятины
      float br = vnoise(vec2(p.x * 0.05, p.y * 1.9)) + 0.5 * vnoise(vec2(p.x * 0.11, p.y * 4.1));
      float sc = smoothstep(0.965, 0.99, vnoise(vec2(p.x * 0.6 + p.y * 0.25, p.y * 0.02 - p.x * 0.012) * vec2(0.35, 9.0)));
      tone = 0.86 + 0.14 * br + 0.35 * sc;
      float h0 = fbm(p * 0.07), e = 0.7;
      g = vec2(fbm((p + vec2(e, 0.0)) * 0.07) - h0, fbm((p + vec2(0.0, e)) * 0.07) - h0) / e * 3.0;
    } else {
      // камень: запечённая текстура (FS_STONE) — наклон, тон, высота
      vec4 st = texture(u_stone, p / ${STONE_P}.0);
      g = (st.rg - 0.5) * 4.0;
      tone = st.b * 2.0;
      hgt = st.a;
    }
    vec2 gf = vec2(dot(g, dx), -dot(g, dy)) / px;         // наклон — в координаты поля (y вниз)

    // Край: скруглённые углы, потёртости (у камня край местами сбит глубже), подушка к краю, тёмный кант
    vec3 es = edgeSd(px);
    // сбит край там, где камень ниже (трещины, впадины), и местами крупнее
    float wear = metal ? 0.0 : clamp((fbm3(p * 0.09 + 5.0) - 0.45) * 6.0 + (0.5 - hgt) * 5.0, 0.0, 2.8) + 0.4 * vnoise(p * 0.5);
    float sd = es.x - wear;
    float W = ${PILLOW}, w = px * 0.75;
    float cut = smoothstep(-w, w, sd);
    float x = clamp(sd / W, 0.0, 1.0);
    float slope = min((1.0 - x) / sqrt(max(1.0 - (1.0 - x) * (1.0 - x), 1e-3)), 4.0) * (metal ? 0.9 : 1.0);
    gf += es.yz * slope;                                  // подушка: к краю поверхность скатывается
    tone *= mix(0.42, 1.0, smoothstep(0.0, 1.5, sd));     // кант
    if (!metal) tone *= 1.0 - 0.18 * (1.0 - smoothstep(0.0, 2.0, es.x - wear * 0.3)) * step(0.4, wear); // сбитое темнее

    vec3 n = normalize(vec3(-gf, 1.0)), L = normalize(vec3(-0.45, -0.89, 0.9));
    float sh = clamp(dot(n, L) / L.z, 0.3, 1.8);
    // кромка: на стороне к свету по скату идёт светлая полоска, на теневой скат темнеет сильнее
    float face = dot(-es.yz, vec2(-0.45, -0.89)), band = smoothstep(0.15, 0.4, x) * (1.0 - smoothstep(0.55, 0.9, x));
    sh += band * (max(face, 0.0) * 0.55 - max(-face, 0.0) * 0.35);
    float spec = pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), metal ? 18.0 : 10.0) * (metal ? 0.6 : 0.4);
    // как у художника: на свету теплее, в тени холоднее
    vec3 tint = mix(vec3(0.9, 0.95, 1.1), vec3(1.07, 1.0, 0.9), smoothstep(0.6, 1.4, sh));
    return vec4(v_col.rgb * tone * sh * (metal ? vec3(1.0) : tint) + spec * v_col.a * (0.25 + 0.75 * v_col.rgb), v_col.a) * cut;
  }
  // Прямой свет прожекторов на верх кирпича. На пол свет считают каскады, и кирпич его заслоняет; но лампы
  // висят выше кирпичей, так что на их верх свет попадает, и друг от друга кирпичи его не загораживают.
  // Считаем, как каскады на полу: диск источника виден под долей направлений ≈ r / πD, — только расстояние
  // берём с высотой лампы над кирпичом и света даём меньше (TOP_K): кирпичи светлее пола и иначе выгорают
  // до белого. n — нормаль фаски (0 — сама грань): обращённая к лампе светлее.
  vec3 topLight(vec2 p, vec2 n) {
    vec3 s = vec3(0.0);
    for (int i = 0; i < ${MAX_TOP}; i++) {
      if (i >= u_ns) break;
      vec2 d = p - u_sp[i].xy;
      float D = max(length(d), 1e-3);
      float cone = smoothstep(u_sd[i].z, u_sd[i].w, dot(d / D, u_sd[i].xy));
      if (cone <= 0.0) continue;
      float k = cone * ${TOP_K / Math.PI} * u_sp[i].z / sqrt(D * D + ${TOP_H * TOP_H}.0);
      if (n != vec2(0.0)) k *= clamp(0.7 - 0.6 * dot(n, d / D), 0.1, 1.3);
      s += u_sc[i] * k;
    }
    return s;
  }
  vec4 shape() {
    float m = v_uv.z;
    if (m < 0.5) return v_col;
    if (m > ${MAT_STONE - 0.5}) return material(m);
    float d = length(v_uv.xy);
    if (m < 1.5) { float f = clamp(1.0 - d, 0.0, 1.0); return v_col * (f * f); }
    float aa = max(fwidth(d) * 1.25, 1e-4);
    float edge = 1.0 - smoothstep(1.0 - aa, 1.0, d);
    if (m < 2.5) return v_col * edge;
    if (m < 3.5) {
      float z = sqrt(max(0.0, 1.0 - d * d));
      vec3 n = vec3(v_uv.xy, z);
      vec3 L = normalize(vec3(-0.45, -0.6, 0.7));
      float diff = max(dot(n, L), 0.0);
      float spec = pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 28.0);
      float rim = pow(1.0 - z, 2.5);
      vec3 c = v_col.rgb * (0.22 + 0.9 * diff) + vec3(spec) * v_col.a * 1.1 + v_col.rgb * rim * 0.7;
      return vec4(c, v_col.a) * edge;
    }
    // кольцо: uv.xy в [-1,1], толщина задаётся через радиус кольца (m-4)
    float w = m - 4.0;
    float ring = 1.0 - smoothstep(0.0, w, abs(d - (1.0 - w)));
    return v_col * ring;
  }
  void main() {
    vec4 c = shape();
    // Освещаемая поверхность: цвет × (рассеянный + глобальный свет). v_lit.x — доля освещения (остальное —
    // собственное свечение), v_lit.yz — смещение в px, откуда брать свет (фаска смотрит наружу).
    if (u_gi > 0.5 && v_lit.x > 0.0) {
      vec2 uv = gl_FragCoord.xy / u_res + vec2(v_lit.y, -v_lit.z) / vec2(${W}.0, ${H}.0);
      vec3 Lc = texture(u_light, uv).rgb;
      // Фаска (задано смещение наружу): светлее та, что обращена к свету, темнее — отвёрнутая. Откуда свет —
      // по градиенту освещённости, насколько он направленный — по его величине относительно самого света.
      if (v_lit.y != 0.0 || v_lit.z != 0.0) {
        vec2 e = 3.0 / vec2(textureSize(u_light, 0));
        vec2 gd = vec2(lum(texture(u_light, uv + vec2(e.x, 0.0)).rgb) - lum(texture(u_light, uv - vec2(e.x, 0.0)).rgb),
                       lum(texture(u_light, uv - vec2(0.0, e.y)).rgb) - lum(texture(u_light, uv + vec2(0.0, e.y)).rgb));
        float gm = length(gd);
        float dk = clamp(gm / (lum(Lc) + 0.03) * 4.0, 0.0, 1.0);
        if (gm > 1e-6) Lc *= 1.0 + 0.75 * dot(normalize(v_lit.yz), gd / gm) * dk;
      }
      if (v_lit.w > 0.0) {
        vec2 p = vec2(gl_FragCoord.x / u_res.x, 1.0 - gl_FragCoord.y / u_res.y) * vec2(${W}.0, ${H}.0);
        Lc += topLight(p, v_lit.yz != vec2(0.0) ? normalize(v_lit.yz) : vec2(0.0)) * v_lit.w;
      }
      vec3 L = u_amb + Lc;
      L /= 1.0 + L * 0.06; // мягкий предел у самого источника
      c.rgb *= mix(vec3(1.0), L, v_lit.x);
    }
    o = c;
  }`;

  const VS_FULL = `#version 300 es
  layout(location=0) in vec2 a_p;
  out vec2 v_uv;
  void main() { v_uv = a_p * 0.5 + 0.5; gl_Position = vec4(a_p, 0.0, 1.0); }`;

  const FS_BG = `#version 300 es
  precision highp float;
  in vec2 v_uv; out vec4 o;
  uniform float u_time; uniform vec3 u_c1; uniform vec3 u_c2; uniform vec2 u_shake;
  uniform sampler2D u_light; uniform vec2 u_res; uniform vec3 u_amb; uniform float u_gi;
  // Вода (water.js): u_shore — y кромки в 64 узлах по ширине поля; u_wtex — рябь (r) и пена (g) на сетке,
  // которая занимает прямоугольник u_wg (x, y, ширина, высота в px поля); ниже u_wet пол ещё мокрый.
  uniform float u_won; uniform vec4 u_shore[16]; uniform sampler2D u_wtex; uniform vec4 u_wg; uniform float u_wet;
  // Ракетка в воде: u_hull — центр, полудлина и радиус (w = 0 — не в воде), u_hullm — высота мениска у борта
  // и ход (−1.5…1.5, у носа вода выше); как в draw.js (paddleWater)
  uniform vec4 u_hull; uniform vec2 u_hullm;
  // Крушение (mine.js): корпус корабля пришельцев за плитами. u_shipA: x — есть ли корабли, y — сколько всё
  // спустилось (px), z, w — верх и низ корпуса на экране; u_shipB: z, w — то же у разбитого, уходящего под воду
  // (z > w — его нет); u_shipC: x — высота рубки, y — номер корабля, z — тревога (бой в рубке, 0…1)
  uniform vec4 u_shipA; uniform vec4 u_shipB; uniform vec4 u_shipC;
  float lum(vec3 c) { return dot(c, vec3(0.3, 0.5, 0.2)); }
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += vn(p) * a; p = p * 2.03 + 7.1; a *= 0.5; } return s; }
  // мягкое плечо: тёмные и средние тона как есть, яркие плавно упираются в потолок
  vec3 shoulder(vec3 col) {
    float l = lum(col), kn = 0.2, mx = 0.55;
    return l > kn ? col * (kn + (mx - kn) * (1.0 - exp(-(l - kn) / (mx - kn)))) / l : col;
  }
  // Пол в точке p (px, с параллаксом); uv — откуда брать глобальный свет
  vec3 floorBase(vec2 p, vec2 uv) {
    float t = u_time;
    vec2 q = p * 0.0032;
    float n = fbm(q + vec2(t * 0.012, -t * 0.02) + fbm(q * 1.7 - t * 0.01));
    vec3 col = mix(u_c1 * 0.025, u_c2 * 0.16, smoothstep(0.35, 0.85, n));
    col += u_c1 * 0.06 * pow(smoothstep(0.55, 0.95, n), 3.0);
    // гекс-сетка
    vec2 g = p / 40.0;
    vec2 r = vec2(1.0, 1.7320508);
    vec2 a = mod(g, r) - r * 0.5, b = mod(g - r * 0.5, r) - r * 0.5;
    vec2 gv = dot(a, a) < dot(b, b) ? a : b;
    vec2 ag = abs(gv);
    float hd = max(dot(ag, normalize(vec2(1.0, 1.7320508))), ag.x);
    float line = smoothstep(0.47, 0.5, hd);
    float pulse = 0.5 + 0.5 * sin(p.y * 0.012 - t * 1.3);
    vec2 sc = floor(p / 3.0);
    float s = h21(sc);
    float tw = 0.6 + 0.4 * sin(t * 2.0 + s * 40.0);
    if (u_gi > 0.5) {
      // Пол: тёмные шестигранные плитки с фаской. Направление на свет — по градиенту освещённости:
      // фаска, обращённая к мячу, ловит свет, противоположная уходит в тень.
      vec3 Lc = texture(u_light, uv).rgb;
      vec2 e = 1.5 / vec2(textureSize(u_light, 0));
      vec2 gd = vec2(lum(texture(u_light, uv + vec2(e.x, 0.0)).rgb) - lum(texture(u_light, uv - vec2(e.x, 0.0)).rgb),
                     lum(texture(u_light, uv - vec2(0.0, e.y)).rgb) - lum(texture(u_light, uv + vec2(0.0, e.y)).rgb));
      float gm = length(gd);
      vec2 ld = gm > 1e-6 ? gd / gm : vec2(0.0);
      float dk = clamp(gm / (lum(Lc) + 0.03) * 2.5, 0.0, 1.0);
      float cell = h21(floor((g - gv) * 2.0 + 0.5));
      vec3 alb = vec3(0.15, 0.155, 0.19) * (0.8 + 0.4 * cell) + mix(u_c1 * 0.02, u_c2 * 0.05, smoothstep(0.35, 0.85, n));
      float bev = smoothstep(0.3, 0.46, hd) * (1.0 - line);
      float facing = dot(gv / max(length(gv), 1e-4), ld) * dk;
      alb *= (1.0 + bev * (1.1 * facing - 0.12)) * (1.0 - 0.65 * line);
      // плечо: пол у самого мяча остаётся градиентом, а не белым пятном, и мяч на нём виден
      col = shoulder(alb * (u_amb + Lc));
      col += u_c2 * line * (0.006 + 0.01 * pulse);
      col += vec3(0.8, 0.9, 1.0) * step(0.9975, s) * tw * 0.25;
      return col;
    }
    col += u_c2 * line * (0.025 + 0.03 * pulse);
    // звёзды
    col += vec3(0.8, 0.9, 1.0) * step(0.9975, s) * tw * 0.5;
    // светлое пятно к низу (подсветка ракетки)
    col += u_c2 * 0.05 * exp(-pow((p.y - 960.0) / 260.0, 2.0));
    return col;
  }
  // ---- Корпус корабля пришельцев ----
  // Обшивка в координатах корабля — едет вниз вместе с плитами: панели со швами, фаской и заклёпками,
  // кое-где решётки вентиляции и иллюминаторы; поперёк — шпангоуты; через четыре ряда — полосы ходовых огней,
  // по которым бежит свет. Наверху — рубка: корпус там выше, в ней панорамное окно; в бою окно и огни мигают
  // красным. Низ корпуса — тёмная кромка в косую полосу. У разбитого огни погашены, сам он темнее.
  float hullTop(float x, float top) { return top + 90.0 * smoothstep(150.0, 230.0, abs(x - 360.0)); }
  vec4 hullAt(vec2 p, vec2 uv, float top, float bot, float alive, float idx) {
    float t = u_time, alarm = u_shipC.z * alive;
    vec2 q = vec2(p.x, p.y - u_shipA.y);
    float ty = hullTop(p.x, top);
    float row = floor(q.y / 60.0);
    vec2 pq = vec2(q.x + mod(row, 2.0) * 45.0, q.y);
    vec2 cell = floor(pq / vec2(90.0, 60.0));
    vec2 f = pq - cell * vec2(90.0, 60.0);
    vec2 e = min(f, vec2(90.0, 60.0) - f);
    float h = h21(cell + idx * 17.3);
    vec3 alb = vec3(0.12, 0.13, 0.16) * (0.75 + 0.5 * h);
    float lo = 1.0 - smoothstep(2.0, 6.0, min(f.x, f.y));
    float hi = 1.0 - smoothstep(2.0, 6.0, min(90.0 - f.x, 60.0 - f.y));
    alb *= 1.0 + 0.45 * lo - 0.35 * hi;
    alb *= 1.0 - 0.75 * (1.0 - smoothstep(0.8, 2.0, min(e.x, e.y)));
    alb += vec3(0.1, 0.105, 0.12) * (1.0 - smoothstep(1.0, 2.0, length(e - vec2(6.0))));
    if (h > 0.78 && h < 0.86 && e.x > 14.0 && e.y > 12.0) alb *= 1.0 - 0.5 * step(0.5, fract(f.y / 5.0));
    float rx = abs(mod(p.x - 120.0, 240.0) - 120.0);
    alb = mix(alb, vec3(0.07, 0.075, 0.095) * (1.0 + 0.7 * (1.0 - rx / 8.0)), 1.0 - smoothstep(7.0, 8.5, rx));
    vec3 em = vec3(0.0);
    vec3 lampC = mix(u_c2, vec3(1.0, 0.12, 0.1), alarm);
    // ходовые огни
    float ly = mod(q.y, 240.0) - 120.0;
    if (abs(ly) < 5.0) {
      float li = floor(p.x / 30.0), lx = mod(p.x, 30.0) - 15.0;
      float run = pow(0.5 + 0.5 * sin(li * 0.7 - t * (4.0 + 6.0 * alarm) + floor(q.y / 240.0) * 1.3), 6.0);
      float lamp = 1.0 - smoothstep(1.8, 3.2, length(vec2(lx, ly)));
      alb *= 0.55;
      em += lampC * lamp * (0.12 + 0.9 * run) * alive;
    }
    // иллюминаторы
    if (h > 0.93) {
      float pr = length(f - vec2(45.0, 30.0));
      float glass = 1.0 - smoothstep(8.5, 9.5, pr), ring = 1.0 - smoothstep(11.5, 12.5, pr) - glass;
      alb = mix(alb, vec3(0.24, 0.25, 0.29), ring) * (1.0 - glass);
      em += (vec3(1.0, 0.72, 0.38) * (0.45 + 0.3 * h21(cell + 3.1)) * alive + vec3(0.015, 0.02, 0.03)) * glass;
    }
    // рубка: панорамное окно
    float by = p.y - top;
    if (by < u_shipC.x) {
      vec2 wb = vec2(abs(p.x - 360.0) - 118.0, abs(by - 128.0) - 18.0);
      float box = length(max(wb, 0.0)) + min(max(wb.x, wb.y), 0.0) - 6.0;
      float win = 1.0 - smoothstep(-1.0, 1.0, box), frame = 1.0 - smoothstep(4.0, 6.0, box) - win;
      float mull = 1.0 - smoothstep(1.0, 2.0, abs(mod(p.x - 344.0, 32.0) - 16.0));
      alb = mix(alb, vec3(0.26, 0.27, 0.31), frame) * (1.0 - win);
      vec3 wl = mix(u_c2 * 0.8 + vec3(0.12), vec3(1.0, 0.2, 0.15), alarm * (0.5 + 0.5 * sin(t * 8.0)));
      em += (wl * (0.45 + 0.12 * sin(p.x * 0.05 + t)) * alive + vec3(0.01)) * win * (1.0 - 0.8 * mull);
    }
    // кромки: светлая по верху, тёмная в косую полосу по низу
    float dt = p.y - ty, db = bot - p.y;
    em += lampC * 0.45 * (1.0 - smoothstep(0.0, 3.0, abs(dt - 1.5))) * alive;
    alb *= 1.0 - 0.4 * (1.0 - smoothstep(3.0, 9.0, dt));
    if (db < 18.0) alb = mix(vec3(0.04, 0.04, 0.05), vec3(0.3, 0.24, 0.05), 0.7 * step(0.5, fract((p.x + q.y) / 26.0))) * smoothstep(0.0, 4.0, db);
    vec3 col = u_gi > 0.5 ? shoulder(alb * (u_amb + texture(u_light, uv).rgb) * 1.6) : alb * 0.75;
    col = col * (alive > 0.5 ? 1.0 : 0.6) + em;
    float m = smoothstep(ty - 1.0, ty + 1.0, p.y) * (1.0 - smoothstep(bot - 1.0, bot + 1.0, p.y));
    return vec4(col, m);
  }
  vec3 floorAt(vec2 p, vec2 uv) {
    if (u_shipA.x > 0.5) {
      vec4 hc = vec4(0.0);
      if (p.y > u_shipA.z - 2.0 && p.y < u_shipA.w + 2.0) hc = hullAt(p, uv, u_shipA.z, u_shipA.w, 1.0, u_shipC.y);
      else if (u_shipB.w > u_shipB.z && p.y > u_shipB.z - 2.0 && p.y < u_shipB.w + 2.0) hc = hullAt(p, uv, u_shipB.z, u_shipB.w, 0.0, u_shipC.y - 1.0);
      if (hc.a >= 1.0) return hc.rgb;
      return mix(floorBase(p, uv), hc.rgb, hc.a);
    }
    return floorBase(p, uv);
  }
  float shoreN(int i) { i = clamp(i, 0, 63); return u_shore[i >> 2][i & 3]; }
  // y кромки над x — сплайн Катмулла — Рома по узлам
  float shoreAt(float x) {
    float f = clamp((x - 16.0) / 688.0, 0.0, 1.0) * 63.0;
    int i = int(f);
    float t = f - float(i), a = shoreN(i - 1), b = shoreN(i), c = shoreN(i + 1), d = shoreN(i + 2);
    return b + 0.5 * t * (c - a + t * (2.0 * a - 5.0 * b + 4.0 * c - d + t * (3.0 * (b - c) + d - a)));
  }
  // Расстояние от точки поля до контура ракетки (капсулы); внутри — меньше нуля
  float hullDist(vec2 q) { return length(vec2(max(abs(q.x - u_hull.x) - u_hull.z, 0.0), q.y - u_hull.y)) - u_hull.w; }
  // Каустика в покое: светлые прожилки там, где сумма бегущих волн проходит через ноль
  float caustic(vec2 p, float t) {
    vec2 w = vec2(vn(p * 0.013 + t * 0.11), vn(p * 0.013 - t * 0.09 + 5.2));
    vec2 q = p * 0.045 + w * 4.0;
    float a = sin(q.x + t * 0.8) + sin(q.y * 1.13 - t * 0.7) + sin((q.x + q.y) * 0.71 + t * 0.6);
    return pow(1.0 - clamp(abs(a) * 0.9, 0.0, 1.0), 5.0);
  }
  // Свет над водой (для пены и толщи): глобальный, а без него — ровный
  vec3 lightAt(vec2 uv) { return u_gi > 0.5 ? u_amb + texture(u_light, uv).rgb : vec3(0.1) + u_c2 * 0.06; }
  // Вода в точке поля wf, на d px ниже кромки; p и uv — как у пола
  vec3 waterAt(vec2 wf, float d, vec2 p, vec2 uv) {
    float t = u_time;
    vec2 tuv = (wf - u_wg.xy) / u_wg.zw, tx = 1.0 / vec2(textureSize(u_wtex, 0));
    vec2 c0 = texture(u_wtex, tuv).rg;
    float hl = texture(u_wtex, tuv - vec2(tx.x, 0.0)).r, hr = texture(u_wtex, tuv + vec2(tx.x, 0.0)).r;
    float hu = texture(u_wtex, tuv - vec2(0.0, tx.y)).r, hd = texture(u_wtex, tuv + vec2(0.0, tx.y)).r;
    vec2 grad = vec2(hr - hl, hd - hu) / (2.0 * u_wg.z * tx.x);
    float lap = hl + hr + hu + hd - 4.0 * c0.r;
    // лёгкое медленное колыхание — чтобы вода жила и в покое
    vec2 wind = vec2(sin(wf.y * 0.07 + t * 0.7 + 2.0 * sin(wf.x * 0.019 + t * 0.15)),
                     cos(wf.x * 0.06 - t * 0.6 + 2.0 * sin(wf.y * 0.027 - t * 0.12)));
    float sh = smoothstep(0.0, 12.0, d); // у самой кромки слой тонкий
    vec3 n = normalize(vec3(-(grad * 0.7 + wind * 0.012) * sh, 1.0));
    // пол наклонён: слой толще с глубиной, и дно смещается сильнее
    float dep = d * 0.35;
    vec2 off = n.xy * min(dep, 30.0) * 1.2;
    vec3 fl = floorAt(p + off, uv + vec2(off.x, -off.y) / vec2(720.0, 960.0));
    // каустика: рябь собирает свет под гребнями, в покое по дну медленно ползут бледные прожилки
    float caus = (caustic(wf + off, t * 0.45) * 0.22 + clamp(-lap * 0.2, -0.15, 0.35)) * smoothstep(2.0, 30.0, d);
    fl *= 1.0 + caus;
    if (u_gi < 0.5) fl += caus * vec3(0.015, 0.04, 0.05);
    // толща: красное гаснет быстрее, и вода становится бирюзовой; свет в ней рассеивается
    vec3 Lw = lightAt(uv);
    vec3 tr = exp(-vec3(0.05, 0.016, 0.012) * dep);
    vec3 col = fl * tr + vec3(0.08, 0.32, 0.4) * (Lw + 0.05) * (1.0 - tr);
    if (u_gi > 0.5) col = shoulder(col);
    // отражение зала: склон ряби, обращённый к условному свету (вверх-влево, как у фасок кирпичей), чуть светлее,
    // отвёрнутый — темнее; так круги и след видны, но без бликов
    float facing = dot(n.xy, vec2(-0.45, -0.89));
    col += vec3(0.06, 0.12, 0.14) * clamp(facing * 2.0, -0.2, 0.5) * sh + vec3(0.0, 0.025, 0.035) * sh;
    // пена — у кромки и там, где были всплески; шум рвёт её на клочья
    float nz = vn(wf * 0.18 + vec2(t * 0.6, -t * 0.4)) * 0.6 + vn(wf * 0.45 - t * 0.9) * 0.4;
    float fv = smoothstep(0.35, 0.75, (c0.g * 0.9 + exp(-d / 3.5)) * (0.55 + 0.9 * nz));
    col = mix(col, vec3(0.8, 0.92, 1.0) * (Lw * 1.2 + 0.14), fv * 0.85);
    return col;
  }
  // Мокрый пол выше кромки: темнее и чуть синее; полоса, откуда вода ушла, сохнет постепенно
  vec3 wetFloor(vec3 col, vec2 wf, float d) {
    float w = max(smoothstep(-16.0, 0.0, d), 0.7 * smoothstep(u_wet - 6.0, u_wet + 6.0, wf.y));
    return col * (1.0 - 0.35 * w) + vec3(0.0, 0.004, 0.006) * w;
  }
  void main() {
    vec2 sp = vec2(v_uv.x * 720.0, (1.0 - v_uv.y) * 960.0); // экран, px
    vec2 p = sp + u_shake * 0.35;                            // пол — с параллаксом
    vec2 uv = gl_FragCoord.xy / u_res;
    if (u_won < 0.5) { o = vec4(floorAt(p, uv), 1.0); return; }
    vec2 wf = sp - u_shake;                                  // поле: там же, где ракетка и мяч
    float d = wf.y - shoreAt(wf.x);
    // у борта ракетки вода взбирается на него — кромка изгибается к корпусу (мениск)
    float hd = 1e4;
    if (u_hull.w > 0.0) {
      hd = hullDist(wf);
      float side = clamp((wf.x - u_hull.x) / (u_hull.z + u_hull.w), -1.0, 1.0);
      d += u_hullm.x * max(1.0 + side * u_hullm.y, 0.2) * exp(-max(hd, 0.0) / 4.5);
    }
    vec3 col = d < 1.0 ? floorAt(p, uv) : vec3(0.0);
    if (d < 1.0 && (d > -16.0 || wf.y > u_wet - 6.0)) col = wetFloor(col, wf, d);
    if (d > -1.0) {
      vec3 wc = waterAt(wf, d, p, uv);
      // корпус заслоняет свет: в толще под ним мягкая тень (свет сверху-слева), у самого борта вода темнее
      if (u_hull.w > 0.0) {
        float shade = 0.28 * (1.0 - smoothstep(-6.0, 9.0, hullDist(wf - vec2(3.0, 7.0)))) + 0.2 * exp(-max(hd, 0.0) / 5.0);
        wc *= 1.0 - shade * smoothstep(2.0, 8.0, d);
      }
      col = mix(col, wc, smoothstep(-1.0, 1.0, d));
    }
    o = vec4(col, 1.0);
  }`;

  // ---- Камень кирпичей: текстура, запекаемая один раз при запуске ----
  // Как рисунок художника, только написанный кодом: считается раз, поэтому может быть сколь угодно подробным.
  // Бесшовная, STONE_P px поля на сторону (текстура STONE_N²). Свет на неё не нарисован — его кладёт FS_MAIN
  // по наклону поверхности, так что блики всегда со стороны ламп. Каналы: rg — наклон (0.5 + g/4),
  // b — тон (×2), a — высота (0…1: низины края сбиваются первыми). Свою картинку с теми же каналами можно
  // подложить через R.stoneImage(img).
  const FS_STONE = `#version 300 es
  precision highp float;
  in vec2 v_uv;
  out vec4 o;
  const float P = ${STONE_P}.0;
  float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec2 hash22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
  // бесшовный шум: решётка с периодом n клеток
  float vn(vec2 p, float n) {
    vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
    float a = hash12(mod(i, n)), b = hash12(mod(i + vec2(1.0, 0.0), n));
    float c = hash12(mod(i + vec2(0.0, 1.0), n)), d = hash12(mod(i + 1.0, n));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }
  float fb(vec2 q, float n, int oct) {             // q — px поля, n — клеток на период у первой октавы
    float s = 0.0, a = 0.5, t = 0.0;
    for (int i = 0; i < 8; i++) {
      if (i >= oct) break;
      s += a * vn(q / P * n + float(i) * 17.3, n); t += a; n *= 2.0; a *= 0.5;
    }
    return s / t;
  }
  // Вороной с периодом: x — расстояние до границы ячейки (px), y — её номер, zw — центр
  const float N = ${STONE_CELLS}.0;
  vec4 cells(vec2 q) {
    vec2 x = q / P * N, i = floor(x), f = fract(x), mg = vec2(0.0), mr = vec2(0.0);
    float md = 9.0;
    for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) {
      vec2 g = vec2(float(a), float(b)), r = g + 0.15 + 0.7 * hash22(mod(i + g, N)) - f;
      float d = dot(r, r);
      if (d < md) { md = d; mr = r; mg = g; }
    }
    md = 9.0;
    for (int b = -2; b <= 2; b++) for (int a = -2; a <= 2; a++) {
      vec2 g = mg + vec2(float(a), float(b)), r = g + 0.15 + 0.7 * hash22(mod(i + g, N)) - f;
      if (dot(mr - r, mr - r) > 1e-5) md = min(md, dot(0.5 * (mr + r), normalize(r - mr)));
    }
    vec2 id = mod(i + mg, N);
    return vec4(md * P / N, id.x + id.y * N, (q / P * N + mr) * P / N);
  }
  // Высота (px) и тон в точке
  vec2 stone(vec2 q) {
    vec4 c = cells(q);
    float id = c.y;
    vec2 rnd = hash22(vec2(id, 3.7)), rnd2 = hash22(vec2(id, 9.1));
    // грань скола: наклонная плоскость, чуть выпуклая; на границах — уступы
    vec2 tilt = (rnd - 0.5) * 0.14;
    vec2 rel = q - c.zw;
    // к границе грань сходит на нет — без ступенек, где нет трещины
    float h = (dot(tilt, rel) + (rnd2.x - 0.5) * 1.2) * smoothstep(0.0, 4.0, c.x) - dot(rel, rel) * 0.003;
    // бугры и зерно
    h += (fb(q, 4.0, 5) - 0.5) * 7.0 + (fb(q, 48.0, 3) - 0.5) * 0.7;
    // трещины по части границ: V-образная борозда переменной ширины
    float crackMask = smoothstep(0.6, 0.68, fb(q + 31.0, 10.0, 2));
    float w = 0.6 + 1.0 * fb(q + 7.0, 12.0, 2);
    float groove = 1.0 - smoothstep(0.0, w, c.x);
    h -= crackMask * groove * groove * 1.8;
    // уступ между гранями сглажен на полтора px
    h -= 0.25 * (1.0 - smoothstep(0.0, 2.5, c.x)) * (1.0 - crackMask);
    // поры
    float pore = smoothstep(0.78, 0.9, vn(q / P * 40.0 + 5.0, 40.0));
    h -= pore * 0.9;
    // тон: пятна, у грани свой оттенок, мазки вдоль её направления, тёмное дно трещин и пор, редкие блёстки
    float ang = rnd2.y * 6.2832;
    vec2 dir = vec2(cos(ang), sin(ang));
    float stroke = vn(vec2(dot(q, dir) * 0.08, dot(q, vec2(-dir.y, dir.x)) * 0.6), 1e4);
    float t = 0.84 + 0.32 * fb(q + 50.0, 3.0, 4) + (rnd.x - 0.5) * 0.12 + (stroke - 0.5) * 0.08;
    t *= 1.0 - 0.5 * crackMask * groove * groove - 0.35 * pore;
    t += 0.25 * smoothstep(0.94, 0.985, vn(q / P * 90.0 + 2.0, 90.0));
    return vec2(h, t);
  }
  void main() {
    vec2 q = v_uv * P, e = vec2(0.5 * P / ${STONE_N}.0, 0.0);
    vec2 c = stone(q);
    float gx = (stone(q + e.xy).x - stone(q - e.xy).x) / (2.0 * e.x);
    float gy = (stone(q + e.yx).x - stone(q - e.yx).x) / (2.0 * e.x);
    o = vec4(clamp(0.5 + vec2(gx, gy) * 0.25, 0.0, 1.0), clamp(c.y * 0.5, 0.0, 1.0), clamp(c.x / 14.0 + 0.5, 0.0, 1.0));
  }`;

  const FS_BRIGHT = `#version 300 es
  precision highp float;
  in vec2 v_uv; out vec4 o;
  uniform sampler2D u_tex; uniform vec2 u_texel; uniform float u_thr;
  void main() {
    vec3 c = texture(u_tex, v_uv + u_texel * vec2(-0.5, -0.5)).rgb + texture(u_tex, v_uv + u_texel * vec2(0.5, -0.5)).rgb
           + texture(u_tex, v_uv + u_texel * vec2(-0.5, 0.5)).rgb + texture(u_tex, v_uv + u_texel * vec2(0.5, 0.5)).rgb;
    c *= 0.25;
    float l = max(c.r, max(c.g, c.b));
    float k = u_thr < 0.0 ? 1.0 : smoothstep(u_thr, u_thr + 0.35, l);
    o = vec4(c * k, 1.0);
  }`;

  const FS_BLUR = `#version 300 es
  precision highp float;
  in vec2 v_uv; out vec4 o;
  uniform sampler2D u_tex; uniform vec2 u_dir;
  void main() {
    vec3 s = texture(u_tex, v_uv).rgb * 0.227027;
    s += (texture(u_tex, v_uv + u_dir * 1.3846).rgb + texture(u_tex, v_uv - u_dir * 1.3846).rgb) * 0.316216;
    s += (texture(u_tex, v_uv + u_dir * 3.2308).rgb + texture(u_tex, v_uv - u_dir * 3.2308).rgb) * 0.070270;
    o = vec4(s, 1.0);
  }`;

  const FS_COMP = `#version 300 es
  precision highp float;
  in vec2 v_uv; out vec4 o;
  uniform sampler2D u_scene; uniform sampler2D u_b1; uniform sampler2D u_b2;
  uniform float u_ab; uniform float u_flash; uniform vec3 u_flashCol;
  void main() {
    vec2 d = v_uv - 0.5;
    float ab = 0.0012 + u_ab * 0.006;
    vec3 c;
    c.r = texture(u_scene, v_uv + d * ab).r;
    c.g = texture(u_scene, v_uv).g;
    c.b = texture(u_scene, v_uv - d * ab).b;
    vec3 bl = texture(u_b1, v_uv).rgb * 0.85 + texture(u_b2, v_uv).rgb * 1.15;
    c += bl;
    c += u_flashCol * u_flash;
    float vig = smoothstep(1.05, 0.3, length(d * vec2(1.1, 0.95)));
    c *= mix(0.6, 1.0, vig);
    c *= 0.97 + 0.03 * sin(gl_FragCoord.y * 3.14159);
    c = c / (1.0 + max(c - 0.9, 0.0) * 0.6); // мягкое ограничение пересветов
    o = vec4(c, 1.0);
  }`;

  let gl, canvas;
  let pMain, pBg, pBright, pBlur, pComp;
  let vao, vbo, fullVao;
  let T = null; // render targets
  let hdr = false;
  const FL = 16, MAXV = 3 * 40000;
  const data = new Float32Array(MAXV * FL);
  let nv = 0;
  let cr = 1, cg = 1, cb = 1, ca = 1;
  let dr = 1, dg = 1, db = 1, da = 1;
  let cl = 0, clx = 0, cly = 0, clt = 0; // освещение текущих примитивов (см. R.lit)
  let uView;

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Shader: ' + gl.getShaderInfoLog(s));
    return s;
  }
  function program(vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Link: ' + gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i).name;
      u[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, name); // массив: «u_src[0]» → u.u_src
    }
    return { p, u };
  }

  function target(w, h) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fb, w, h };
  }
  function freeTarget(t) { if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); } }

  R.init = function (cv) {
    canvas = cv;
    // Сглаживание холсту ни к чему: на него ложится только композит во весь экран, а сцена сглажена своим
    // MSAA-буфером (см. R.resize). Сначала просим контекст без «серьёзной потери скорости»: не дали — видеокарты
    // нет (или браузер её не пускает) и рисует процессор (R.software); main.js тогда начинает с лёгкого качества.
    const opts = { antialias: false, alpha: false, premultipliedAlpha: false };
    gl = canvas.getContext('webgl2', { ...opts, failIfMajorPerformanceCaveat: true });
    R.software = !gl;
    if (!gl) gl = canvas.getContext('webgl2', opts);
    if (!gl) return false;
    hdr = !!gl.getExtension('EXT_color_buffer_float');
    tq = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    R.gpu = tq ? { frame: 0, gi: 0 } : null;
    // Название видеокарты — чтобы запомненное автокачество относилось к ней (main.js), и класс: встроенная
    // (и мобильная) видеокарта тянет заметно меньше, авто начинает с ней с лёгкого качества
    try {
      const di = gl.getExtension('WEBGL_debug_renderer_info');
      R.gpuName = String(gl.getParameter(di ? di.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
    } catch (e) { R.gpuName = ''; }
    R.weakGpu = /Intel|Mali|Adreno|PowerVR|Radeon\(TM\) Graphics|Radeon Graphics|Vega \d+ Graphics/i.test(R.gpuName)
      && !/\bArc\b/i.test(R.gpuName);
    pMain = program(VS_MAIN, FS_MAIN);
    pBg = program(VS_FULL, FS_BG);
    pBright = program(VS_FULL, FS_BRIGHT);
    pBlur = program(VS_FULL, FS_BLUR);
    pComp = program(VS_FULL, FS_COMP);
    uView = pMain.u.u_view;

    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    const st = FL * 4;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, st, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, st, 8);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, st, 24);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, st, 36);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 3, gl.FLOAT, false, st, 52);

    fullVao = gl.createVertexArray();
    gl.bindVertexArray(fullVao);
    const fb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, fb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindVertexArray(null);
    // глобальное освещение — только при float-целях рендера
    if (hdr && AK.GI) {
      try { AK.GI.init(gl, program, full, VS_FULL); } catch (e) { console.warn('Глобальное освещение недоступно:', e); }
    }
    R.giAvailable = !!(AK.GI && AK.GI.ready);
    bakeStone();
    R.ok = true;
    return true;
  };

  R.resize = function (pw, ph) {
    if (!R.ok) return;
    canvas.width = pw; canvas.height = ph;
    if (T) for (const k in T) freeTarget(T[k]);
    const w2 = Math.max(1, pw >> 1), h2 = Math.max(1, ph >> 1);
    const w4 = Math.max(1, pw >> 2), h4 = Math.max(1, ph >> 2);
    T = {
      scene: target(pw, ph),
      a1: target(w2, h2), b1: target(w2, h2),
      a2: target(w4, h4), b2: target(w4, h4),
    };
    // MSAA-буфер для сцены (рисуем в него, затем blit в текстуру); R.aa = false — без него: процессору,
    // если рисует он, сглаживание обходится дороже всего, кроме света
    if (msaa) { gl.deleteRenderbuffer(msaa.rb); gl.deleteFramebuffer(msaa.fb); msaa = null; }
    const samples = R.aa ? Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0) : 0;
    if (samples > 1) {
      const rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, hdr ? gl.RGBA16F : gl.RGBA8, pw, ph);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) msaa = { rb, fb, w: pw, h: ph };
      else { gl.deleteRenderbuffer(rb); gl.deleteFramebuffer(fb); }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };
  let msaa = null;
  R.aa = true; R.software = false; R.weakGpu = false; R.gpuName = '';

  // Запекает текстуру камня (FS_STONE) в STONE_N² с мипмапами, бесшовную
  let stoneTex = null;
  function stoneParams() {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const an = gl.getExtension('EXT_texture_filter_anisotropic');
    if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  function bakeStone() {
    const pr = program(VS_FULL, FS_STONE), t = { tex: gl.createTexture() };
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, STONE_N, STONE_N, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    t.fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    gl.viewport(0, 0, STONE_N, STONE_N);
    gl.disable(gl.BLEND);
    gl.useProgram(pr.p);
    full();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(t.fb);
    gl.deleteProgram(pr.p);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    stoneParams();
    stoneTex = t.tex;
    gl.useProgram(pMain.p);
    gl.uniform1i(pMain.u.u_stone, 5);
    bindTex(5, stoneTex);
  }
  // Своя текстура камня вместо запечённой (каналы — как у FS_STONE; сторона — степень двойки)
  R.stoneImage = img => {
    gl.bindTexture(gl.TEXTURE_2D, stoneTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
    stoneParams();
  };

  function full() { gl.bindVertexArray(fullVao); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  function bindTex(unit, tex) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); }
  function to(t) { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null); gl.viewport(0, 0, t ? t.w : canvas.width, t ? t.h : canvas.height); }

  // ---- Глобальное освещение ----
  // R.gi — есть ли свет в этом кадре; R.giOn — выбор игрока; R.amb — рассеянный свет, который есть везде.
  // R.giEvery — раз во сколько кадров свет считается заново: 2 — через кадр, в остальных кадрах рисунок берёт
  // прошлый. Свет меняется плавно, на глаз разница почти не видна, а работы у видеокарты от него вдвое меньше.
  R.gi = false; R.giOn = true; R.giAvailable = false; R.giDebug = -1; R.amb = [0.1, 0.105, 0.13]; R.giEvery = 1;
  let giTex = null, giPhase = 0; // giTex — карта света, посчитанная в прошлый раз (сменилось качество — её нет)
  R.toggleGI = () => { R.giOn = !R.giOn; return R.giOn && R.giAvailable; };

  // ---- Время видеокарты ----
  // Сколько видеокарта на самом деле рисует кадр (EXT_disjoint_timer_query_webgl2, если браузер его даёт):
  // отдельно свет (сцена освещения и каскады) и всё остальное. Ответ приходит через кадр-другой, поэтому
  // R.gpu — последний известный кадр, мс: frame — весь, gi — из него свет; null — замерять нечем.
  let tq = null, gpuOpen = null, gpuN = 0, giN = -1, giMs = 0;
  const gpuQ = [], gpuFree = [];
  function gpuStart(tag) {
    if (!tq || gpuOpen) return;
    const q = gpuFree.pop() || gl.createQuery();
    gl.beginQuery(tq.TIME_ELAPSED_EXT, q);
    gpuOpen = { q, tag, n: gpuN };
  }
  function gpuStop() {
    if (!gpuOpen) return;
    gl.endQuery(tq.TIME_ELAPSED_EXT);
    gpuQ.push(gpuOpen); gpuOpen = null;
  }
  // Готовые ответы — по порядку; если видеокарта сбилась (сменила частоту, переключилась), замеры в полёте
  // недостоверны и выбрасываются
  function gpuPoll() {
    if (!tq) return;
    const bad = gl.getParameter(tq.GPU_DISJOINT_EXT);
    while (gpuQ.length) {
      const x = gpuQ[0];
      if (!bad && !gl.getQueryParameter(x.q, gl.QUERY_RESULT_AVAILABLE)) break;
      gpuQ.shift(); gpuFree.push(x.q);
      if (bad) continue;
      const ms = gl.getQueryParameter(x.q, gl.QUERY_RESULT) / 1e6;
      if (x.tag === 'gi') { giN = x.n; giMs = ms; }
      else { R.gpu.gi = giN === x.n ? giMs : 0; R.gpu.frame = ms + R.gpu.gi; }
    }
  }

  function batchTo(fb, w, h, shx, shy) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.viewport(0, 0, w, h);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(pMain.p);
    gl.uniform4f(uView, 2 / W, -2 / H, -1 + (2 * shx) / W, 1 - (2 * shy) / H);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    nv = 0; cl = clx = cly = clt = 0;
  }

  // Сцена освещения: rgb — излучение, альфа — заслонка. Рисуется теми же примитивами в низком разрешении.
  let giShx = 0, giShy = 0;
  R.beginGI = function (shx, shy) {
    R.gi = R.giOn && R.giAvailable;
    if (!R.gi) { giTex = null; return false; }
    giPhase = (giPhase + 1) % Math.max(1, R.giEvery);
    if (giPhase && giTex === AK.GI.light) return false; // этот кадр — со светом прошлого
    giTex = AK.GI.light; giPhase = 0;
    gpuStart('gi');
    const t = AK.GI.scene;
    batchTo(t.fb, t.w, t.h, shx, shy);
    giShx = shx; giShy = shy; AK.GI.ns = 0;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(pMain.u.u_gi, 0);
    return true;
  };
  // Аналитический источник-диск (см. gi.js): мяч — непрозрачный, лампа в полу — прозрачная.
  // false — если мест нет и его надо нарисовать в растр.
  R.giLight = function (x, y, r, er, eg, eb, opaque) {
    const t = AK.GI.scene;
    return AK.GI.addLight((x + giShx) * t.w / W, (H - y - giShy) * t.h / H, r * t.w / W, er, eg, eb, opaque);
  };
  // Прожектор: светит в конус с осью под углом ang (в координатах поля) и полууглом half; soft — доля
  // полуугла, на которой свет мягко гаснет к краю конуса.
  R.giSpot = function (x, y, r, er, eg, eb, ang, half, soft) {
    const t = AK.GI.scene;
    return AK.GI.addLight((x + giShx) * t.w / W, (H - y - giShy) * t.h / H, r * t.w / W, er, eg, eb, false,
      Math.cos(ang), -Math.sin(ang), Math.cos(half), Math.cos(half * (1 - soft)));
  };
  R.endGI = function (sky) {
    flush();
    gl.disable(gl.BLEND);
    bindTex(3, null);
    AK.GI.compute(sky);
    gpuStop();
  };

  // Корпуса кораблей в этом кадре (задаются до R.begin): null — их нет, иначе { scroll, a: [верх, низ],
  // b: [верх, низ] разбитого или null, bridge — высота рубки, n — номер корабля, alarm — тревога 0…1 }
  let shipU = null;
  R.ships = s => { shipU = s; };
  let frameShake = [0, 0];
  R.begin = function (time, shx, shy, c1, c2) {
    gpuPoll();
    gpuStart('main');
    frameShake = [shx, shy];
    to(msaa || T.scene);
    gl.disable(gl.BLEND);
    const gi = R.gi ? 1 : 0;
    if (gi) bindTex(3, AK.GI.light.tex);
    gl.useProgram(pBg.p);
    gl.uniform1f(pBg.u.u_time, time);
    gl.uniform3fv(pBg.u.u_c1, c1);
    gl.uniform3fv(pBg.u.u_c2, c2);
    gl.uniform2f(pBg.u.u_shake, shx, shy);
    gl.uniform1f(pBg.u.u_gi, gi);
    gl.uniform1i(pBg.u.u_light, 3);
    gl.uniform2f(pBg.u.u_res, canvas.width, canvas.height);
    gl.uniform3fv(pBg.u.u_amb, R.amb);
    const sh = shipU;
    gl.uniform4f(pBg.u.u_shipA, sh ? 1 : 0, sh ? sh.scroll : 0, sh ? sh.a[0] : 0, sh ? sh.a[1] : 0);
    gl.uniform4f(pBg.u.u_shipB, 0, 0, sh && sh.b ? sh.b[0] : 1, sh && sh.b ? sh.b[1] : 0);
    gl.uniform4f(pBg.u.u_shipC, sh ? sh.bridge : 0, sh ? sh.n : 0, sh ? sh.alarm : 0, 0);
    waterUniforms();
    full();
    const t = msaa || T.scene;
    batchTo(t.fb, t.w, t.h, shx, shy);
    gl.uniform1f(pMain.u.u_gi, gi);
    gl.uniform1i(pMain.u.u_light, 3);
    bindTex(5, stoneTex);
    gl.uniform2f(pMain.u.u_res, canvas.width, canvas.height);
    gl.uniform3fv(pMain.u.u_amb, R.amb);
    gl.uniform1i(pMain.u.u_ns, top.n);
    if (top.n) {
      for (let i = 0; i < top.n; i++) { top.ps[i * 3] = top.p[i * 3] + shx; top.ps[i * 3 + 1] = top.p[i * 3 + 1] + shy; top.ps[i * 3 + 2] = top.p[i * 3 + 2]; }
      gl.uniform3fv(pMain.u.u_sp, top.ps); gl.uniform4fv(pMain.u.u_sd, top.d); gl.uniform3fv(pMain.u.u_sc, top.c);
    }
  };

  // Прожекторы, которые светят на верх кирпичей в этом кадре (задаются до R.begin): x, y — источник в px поля,
  // r — его радиус, ang — ось луча, half — полуугол конуса, soft — доля полуугла, на которой свет гаснет
  // к краю (как у R.giSpot), col — излучение.
  const top = { n: 0, p: new Float32Array(MAX_TOP * 3), ps: new Float32Array(MAX_TOP * 3), d: new Float32Array(MAX_TOP * 4), c: new Float32Array(MAX_TOP * 3) };
  R.topLights = function (list) {
    top.n = Math.min(list.length, MAX_TOP);
    for (let i = 0; i < top.n; i++) {
      const s = list[i];
      top.p.set([s.x, s.y, s.r], i * 3);
      top.d.set([Math.cos(s.ang), Math.sin(s.ang), Math.cos(s.half), Math.cos(s.half * (1 - s.soft))], i * 4);
      top.c.set(s.col, i * 3);
    }
  };

  // Вода в этом кадре (задаётся до R.begin): w — AK.Water или null. Рябь и пена уходят в текстуру RG16F
  // на четвёртом блоке. hull — ракетка в воде: [x, y, полудлина, радиус, высота мениска, ход] или null.
  const wat = { w: null, hull: null };
  let wTex = null, wTw = 0, wTh = 0;
  R.water = function (w, hull = null) { wat.w = w; wat.hull = hull; };
  function waterUniforms() {
    const w = wat.w, u = pBg.u;
    // сэмплер воды смотрит в свой блок всегда: по умолчанию он смотрел бы в нулевой, где лежит цель рендера
    gl.uniform1i(u.u_wtex, 4);
    gl.uniform1f(u.u_won, w ? 1 : 0);
    gl.activeTexture(gl.TEXTURE4);
    if (!wTex) {
      wTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, wTex);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    } else gl.bindTexture(gl.TEXTURE_2D, wTex);
    if (!w) return;
    if (wTw !== w.cols || wTh !== w.rows) {
      wTw = w.cols; wTh = w.rows;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, wTw, wTh, 0, gl.RG, gl.FLOAT, w.tex);
    } else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, wTw, wTh, gl.RG, gl.FLOAT, w.tex);
    gl.uniform4f(u.u_wg, w.x0, w.y0, w.cols * w.cell, w.rows * w.cell);
    gl.uniform4fv(u.u_shore, w.shore);
    gl.uniform1f(u.u_wet, w.wet);
    const hl = wat.hull;
    gl.uniform4f(u.u_hull, hl ? hl[0] : 0, hl ? hl[1] : 0, hl ? hl[2] : 0, hl ? hl[3] : 0);
    gl.uniform2f(u.u_hullm, hl ? hl[4] : 0, hl ? hl[5] : 0);
  }

  function flush() {
    if (!nv) return;
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, nv * FL);
    gl.drawArrays(gl.TRIANGLES, 0, nv);
    nv = 0;
  }

  R.end = function (aberration, flash, flashCol) {
    flush();
    gl.disable(gl.BLEND);
    if (msaa) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaa.fb);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.scene.fb);
      gl.blitFramebuffer(0, 0, msaa.w, msaa.h, 0, 0, msaa.w, msaa.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    }
    // яркая часть -> половинное разрешение
    gl.useProgram(pBright.p);
    to(T.a1);
    bindTex(0, T.scene.tex);
    gl.uniform1i(pBright.u.u_tex, 0);
    gl.uniform2f(pBright.u.u_texel, 1 / T.scene.w, 1 / T.scene.h);
    gl.uniform1f(pBright.u.u_thr, 0.62);
    full();
    gl.useProgram(pBlur.p);
    gl.uniform1i(pBlur.u.u_tex, 0);
    to(T.b1); bindTex(0, T.a1.tex); gl.uniform2f(pBlur.u.u_dir, 1 / T.a1.w, 0); full();
    to(T.a1); bindTex(0, T.b1.tex); gl.uniform2f(pBlur.u.u_dir, 0, 1 / T.a1.h); full();
    // четверть разрешения — широкое свечение
    gl.useProgram(pBright.p);
    to(T.a2); bindTex(0, T.a1.tex);
    gl.uniform2f(pBright.u.u_texel, 1 / T.a1.w, 1 / T.a1.h);
    gl.uniform1f(pBright.u.u_thr, -1);
    full();
    gl.useProgram(pBlur.p);
    for (let i = 0; i < 2; i++) {
      const s = 1 + i;
      to(T.b2); bindTex(0, T.a2.tex); gl.uniform2f(pBlur.u.u_dir, s / T.a2.w, 0); full();
      to(T.a2); bindTex(0, T.b2.tex); gl.uniform2f(pBlur.u.u_dir, 0, s / T.a2.h); full();
    }
    // композит
    to(null);
    gl.useProgram(pComp.p);
    bindTex(0, T.scene.tex); gl.uniform1i(pComp.u.u_scene, 0);
    bindTex(1, T.a1.tex); gl.uniform1i(pComp.u.u_b1, 1);
    bindTex(2, T.a2.tex); gl.uniform1i(pComp.u.u_b2, 2);
    gl.uniform1f(pComp.u.u_ab, aberration || 0);
    gl.uniform1f(pComp.u.u_flash, flash || 0);
    gl.uniform3fv(pComp.u.u_flashCol, flashCol || [1, 1, 1]);
    full();
    if (R.gi && R.giDebug >= 0) AK.GI.show(R.giDebug, 0.5);
    gl.activeTexture(gl.TEXTURE0);
    gpuStop();
    gpuN++;
  };

  // ---- Примитивы ----
  function ensure(k) { if (nv + k > MAXV) flush(); }
  function vert(x, y, r, g, b, a, u, v, m) {
    const i = nv * FL;
    data[i] = x; data[i + 1] = y; data[i + 2] = r; data[i + 3] = g; data[i + 4] = b; data[i + 5] = a;
    data[i + 6] = u; data[i + 7] = v; data[i + 8] = m;
    data[i + 9] = cl; data[i + 10] = clx; data[i + 11] = cly; data[i + 12] = clt;
    data[i + 13] = ce0; data[i + 14] = ce1; data[i + 15] = ce2;
    nv++;
  }
  let ce0 = 0, ce1 = 0, ce2 = 0; // края кирпича у следующей вершины (R.bevelM, R.faceM)

  // Освещение следующих примитивов: k — доля освещения (0 — светится сам, 1 — только отражает свет),
  // ox, oy — смещение в px, откуда брать свет (для граней, обращённых наружу); top — это верх кирпича,
  // и на него светят прожекторы (см. R.topLights).
  R.lit = (k = 0, ox = 0, oy = 0, top = 0) => { cl = k; clx = ox; cly = oy; clt = top; };

  // add: 0 — обычное смешивание, 1 — аддитивное (свечение). R.fade(f) делает всё, что рисуется дальше, в f раз
  // прозрачнее (стекло, призрачные кирпичи); R.fade(1) — обратно.
  let fade = 1;
  R.fade = f => { fade = f; };
  R.color = (r, g, b, a = 1, add = 0) => { a *= fade; cr = r * a; cg = g * a; cb = b * a; ca = a * (1 - add); };
  R.color2 = (r, g, b, a = 1, add = 0) => { a *= fade; dr = r * a; dg = g * a; db = b * a; da = a * (1 - add); };

  R.tri = (x0, y0, x1, y1, x2, y2) => {
    ensure(3);
    vert(x0, y0, cr, cg, cb, ca, 0, 0, 0);
    vert(x1, y1, cr, cg, cb, ca, 0, 0, 0);
    vert(x2, y2, cr, cg, cb, ca, 0, 0, 0);
  };
  R.quad = (x0, y0, x1, y1, x2, y2, x3, y3) => { R.tri(x0, y0, x1, y1, x2, y2); R.tri(x0, y0, x2, y2, x3, y3); };
  R.rect = (x, y, w, h) => R.quad(x, y, x + w, y, x + w, y + h, x, y + h);

  // Квадрат с градиентом по вертикали: color сверху, color2 снизу.
  R.rectV = (x, y, w, h) => {
    ensure(6);
    vert(x, y, cr, cg, cb, ca, 0, 0, 0); vert(x + w, y, cr, cg, cb, ca, 0, 0, 0); vert(x + w, y + h, dr, dg, db, da, 0, 0, 0);
    vert(x, y, cr, cg, cb, ca, 0, 0, 0); vert(x + w, y + h, dr, dg, db, da, 0, 0, 0); vert(x, y + h, dr, dg, db, da, 0, 0, 0);
  };

  // Четырёхугольник с градиентом: первые две вершины цвета color, вторые две — color2
  R.quadG = (x0, y0, x1, y1, x2, y2, x3, y3) => {
    ensure(6);
    vert(x0, y0, cr, cg, cb, ca, 0, 0, 0); vert(x1, y1, cr, cg, cb, ca, 0, 0, 0); vert(x2, y2, dr, dg, db, da, 0, 0, 0);
    vert(x0, y0, cr, cg, cb, ca, 0, 0, 0); vert(x2, y2, dr, dg, db, da, 0, 0, 0); vert(x3, y3, dr, dg, db, da, 0, 0, 0);
  };

  // Четырёхугольник сетки: вершины i0…i3 из xy (x, y), у каждой свой цвет из rgba (r, g, b, a) — плавная
  // светотень по объёмному телу
  function mv(xy, c, i) {
    const a = c[i * 4 + 3] * fade;
    vert(xy[i * 2], xy[i * 2 + 1], c[i * 4] * a, c[i * 4 + 1] * a, c[i * 4 + 2] * a, a, 0, 0, 0);
  }
  R.quadM = (xy, rgba, i0, i1, i2, i3) => {
    ensure(6);
    mv(xy, rgba, i0); mv(xy, rgba, i1); mv(xy, rgba, i2);
    mv(xy, rgba, i0); mv(xy, rgba, i2); mv(xy, rgba, i3);
  };

  // ---- Кирпич с материалом (FS_MAIN material) ----
  // Ребро фаски i (вершины i → j): снаружи (A, B) — край, внутри (C, D) — грань. lo — внешний многоугольник
  // в координатах кирпича, li — внутренний, (ou, ov) — сдвиг-сид узора, eg — R.edges кирпича.
  R.MAT_STONE = MAT_STONE; R.MAT_SOLID = MAT_SOLID; R.MAT_METAL = MAT_METAL;
  R.bevelM = (wo, wi, lo, li, i, j, ou, ov, mat, eg) => {
    ensure(6);
    const i2 = i * 2, j2 = j * 2, e = i * 12;
    const P = [[wo[i2], wo[i2 + 1], lo[i2], lo[i2 + 1], 0], [wo[j2], wo[j2 + 1], lo[j2], lo[j2 + 1], 3],
               [wi[j2], wi[j2 + 1], li[j2], li[j2 + 1], 6], [wi[i2], wi[i2 + 1], li[i2], li[i2 + 1], 9]];
    for (const q of [P[0], P[1], P[2], P[0], P[2], P[3]]) {
      ce0 = eg[e + q[4]]; ce1 = eg[e + q[4] + 1]; ce2 = eg[e + q[4] + 2];
      vert(q[0], q[1], cr, cg, cb, ca, q[2] + ou, q[3] + ov, mat);
    }
    ce0 = ce1 = ce2 = 0;
  };
  // Расстояния у вершин фасок до краёв: на ребро 12 чисел — у A, B, C, D (до своего ребра, до прямой
  // предыдущего и следующего). Угол тупее ~130° не скругляется (99). lo, li — как у R.bevelM; o — обход.
  R.edges = (lo, li, o) => {
    const n = lo.length / 2, out = new Float32Array(n * 12);
    const line = i => {
      const j = (i + 1) % n, ex = lo[j * 2] - lo[i * 2], ey = lo[j * 2 + 1] - lo[i * 2 + 1], l = Math.hypot(ex, ey) || 1;
      return [lo[i * 2], lo[i * 2 + 1], (-o * ey) / l, (o * ex) / l, ex / l, ey / l];
    };
    const L = []; for (let i = 0; i < n; i++) L.push(line(i));
    const dist = (q, x, y) => (x - q[0]) * q[2] + (y - q[1]) * q[3];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, c = L[i], pv = L[(i - 1 + n) % n], nx = L[j];
      const roundP = pv[4] * c[4] + pv[5] * c[5] < 0.64, roundN = c[4] * nx[4] + c[5] * nx[5] < 0.64;
      const pts = [lo[i * 2], lo[i * 2 + 1], lo[j * 2], lo[j * 2 + 1], li[j * 2], li[j * 2 + 1], li[i * 2], li[i * 2 + 1]];
      for (let v = 0; v < 4; v++) {
        const x = pts[v * 2], y = pts[v * 2 + 1], b = i * 12 + v * 3;
        out[b] = Math.max(0, dist(c, x, y));
        out[b + 1] = roundP ? dist(pv, x, y) : 99;
        out[b + 2] = roundN ? dist(nx, x, y) : 99;
      }
    }
    return out;
  };
  // Грань: веер, как R.polyShade, из центра кирпича (cx, cy) — в его координатах (0, 0); li — многоугольник
  // грани в координатах кирпича; до краёв всюду не меньше ширины фаски bw.
  R.faceM = (v, li, cx, cy, lx, ly, k, ou, ov, mat, bw) => {
    const n = v.length / 2;
    ensure(n * 3);
    ce0 = bw; ce1 = ce2 = 99;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = v[i * 2], ay = v[i * 2 + 1], bx = v[j * 2], by = v[j * 2 + 1];
      let dx = ax - cx, dy = ay - cy, l = Math.hypot(dx, dy) || 1;
      const sa = 1 + k * ((dx * lx + dy * ly) / l);
      dx = bx - cx; dy = by - cy; l = Math.hypot(dx, dy) || 1;
      const sb = 1 + k * ((dx * lx + dy * ly) / l);
      vert(cx, cy, dr, dg, db, da, ou, ov, mat);
      vert(ax, ay, cr * sa, cg * sa, cb * sa, ca, li[i * 2] + ou, li[i * 2 + 1] + ov, mat);
      vert(bx, by, cr * sb, cg * sb, cb * sb, ca, li[j * 2] + ou, li[j * 2 + 1] + ov, mat);
    }
    ce0 = ce1 = ce2 = 0;
  };

  R.poly = v => {
    const n = v.length / 2;
    ensure((n - 2) * 3);
    for (let i = 1; i < n - 1; i++) {
      vert(v[0], v[1], cr, cg, cb, ca, 0, 0, 0);
      vert(v[i * 2], v[i * 2 + 1], cr, cg, cb, ca, 0, 0, 0);
      vert(v[i * 2 + 2], v[i * 2 + 3], cr, cg, cb, ca, 0, 0, 0);
    }
  };

  // Веер из центра (cx,cy) цвета color2 к краям цвета color, с куполообразной подсветкой краёв.
  // lx,ly — направление на свет; k — сила.
  R.polyShade = (v, cx, cy, lx, ly, k) => {
    const n = v.length / 2;
    ensure(n * 3);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = v[i * 2], ay = v[i * 2 + 1], bx = v[j * 2], by = v[j * 2 + 1];
      let dx = ax - cx, dy = ay - cy, l = Math.hypot(dx, dy) || 1;
      const sa = 1 + k * ((dx * lx + dy * ly) / l);
      dx = bx - cx; dy = by - cy; l = Math.hypot(dx, dy) || 1;
      const sb = 1 + k * ((dx * lx + dy * ly) / l);
      vert(cx, cy, dr, dg, db, da, 0, 0, 0);
      vert(ax, ay, cr * sa, cg * sa, cb * sa, ca, 0, 0, 0);
      vert(bx, by, cr * sb, cg * sb, cb * sb, ca, 0, 0, 0);
    }
  };

  // Луч прожектора: веер из (x,y) с осью под углом ang, полууглом half и длиной len. У вершины — color,
  // на дальнем краю — color2; поперёк луча яркость спадает к краям веера до нуля.
  R.beam = (x, y, ang, half, len, seg = 10) => {
    ensure(seg * 3);
    for (let i = 0; i < seg; i++) {
      const s0 = -1 + (2 * i) / seg, s1 = -1 + (2 * (i + 1)) / seg;
      const f0 = 1 - s0 * s0, f1 = 1 - s1 * s1, fa = (f0 + f1) * 0.5;
      const a0 = ang + s0 * half, a1 = ang + s1 * half;
      vert(x, y, cr * fa, cg * fa, cb * fa, ca * fa, 0, 0, 0);
      vert(x + Math.cos(a0) * len, y + Math.sin(a0) * len, dr * f0, dg * f0, db * f0, da * f0, 0, 0, 0);
      vert(x + Math.cos(a1) * len, y + Math.sin(a1) * len, dr * f1, dg * f1, db * f1, da * f1, 0, 0, 0);
    }
  };

  R.line = (x0, y0, x1, y1, w) => {
    let dx = x1 - x0, dy = y1 - y0;
    const l = Math.hypot(dx, dy) || 1;
    dx = (-dy / l) * w * 0.5; dy = ((x1 - x0) / l) * w * 0.5;
    R.quad(x0 + dx, y0 + dy, x1 + dx, y1 + dy, x1 - dx, y1 - dy, x0 - dx, y0 - dy);
  };

  function sprite(x, y, r, m) {
    ensure(6);
    const x0 = x - r, x1 = x + r, y0 = y - r, y1 = y + r;
    vert(x0, y0, cr, cg, cb, ca, -1, -1, m); vert(x1, y0, cr, cg, cb, ca, 1, -1, m); vert(x1, y1, cr, cg, cb, ca, 1, 1, m);
    vert(x0, y0, cr, cg, cb, ca, -1, -1, m); vert(x1, y1, cr, cg, cb, ca, 1, 1, m); vert(x0, y1, cr, cg, cb, ca, -1, 1, m);
  }
  R.soft = (x, y, r) => sprite(x, y, r, 1);
  R.disc = (x, y, r) => sprite(x, y, r, 2);
  R.sphere = (x, y, r) => sprite(x, y, r, 3);
  // Кольцо; thick — относительная толщина (0..1)
  R.ring = (x, y, r, thick) => sprite(x, y, r, 4 + U_clamp(thick, 0.01, 0.99));
  const U_clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

  AK.R = R;
})(window.AK);
