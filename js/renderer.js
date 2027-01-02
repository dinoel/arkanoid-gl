'use strict';
// WebGL2-рендерер: пакетная отрисовка треугольников (сплошные, мягкие спрайты, AA-диски, шаровое
// затенение), морская панорама и процедурная обшивка, глобальное освещение (gi.js), HDR-bloom в два уровня и финальный композит.
(function (AK) {
  const W = 720, H = 960;
  const R = { W, H, ok: false };
  const MAX_TOP = 12; // прожекторов, которые светят на верх кирпичей
  const MAX_WARP = 4;  // ударных волн, которые преломляют картину
  const TOP_H = 60;   // на сколько px лампы выше верха кирпичей
  const LIM_TOP = '1.0', LIM_RISE = '3.0'; // когда светят одни прожекторы: самый яркий свет на кирпиче и насколько поднят слабый
  const TOP_K = 0.7;  // доля света на верх: светлый кирпич не должен пересвечиваться до белого
  // Материалы кирпичей (FS_MAIN material): полированный камень, металл
  const MAT_STONE = 100, MAT_METAL = 500, MAT_GLASS = 800, CELL = 900; // CELL — капсула взрывного кирпича (charge.js); от 1000 — живая плоть (flesh-gl.js)
  const STONE_N = 512, STONE_P = 256, STONE_CELLS = 9; // текстура камня: texel², px поля, граней на период
  const HAZE = 6; // дымка луча лампы (R.beam)
  const GLASS = 16; // px: радиус стекла прожектора — такой ширины луч из него и выходит
  const SPOT = 7; // прожектор: кадры картинки (R.spot)
  const POOL = 8; // пятно света на стене от приподнятой лампы (R.pool)
  const RISE = 84; // насколько такая лампа поднята над стеной, px
  const ROUND = "4.5"; // px: радиус скругления углов кирпича (не больше ширины фаски)
  const PILLOW = '4.5'; // px: ширина подушки у края
  const DOME = 7; // блеск: этим числом в R.faceM записан наклон у края грани

  const VS_MAIN = `#version 300 es
  layout(location=0) in vec2 a_pos;
  layout(location=1) in vec4 a_col;
  layout(location=2) in vec3 a_uv;
  layout(location=3) in vec4 a_lit;
  layout(location=4) in vec3 a_edge;
  uniform vec4 u_view;
  out vec4 v_col; out vec3 v_uv; out vec4 v_lit; out vec3 v_edge;
  void main() {
    v_col = a_col; v_uv = a_uv; v_edge = a_edge;
    v_lit = vec4(a_lit.x / 255.0, (a_lit.yz - 128.0) / 16.0, a_lit.w / 255.0); // R.lit
    gl_Position = vec4(a_pos * u_view.xy + u_view.zw, 0.0, 1.0);
  }`;

  const FS_MAIN = `#version 300 es
  precision highp float;
  in vec4 v_col; in vec3 v_uv; in vec4 v_lit; in vec3 v_edge;
  uniform sampler2D u_stone, u_spot;
  uniform sampler2D u_light; uniform vec2 u_vy; uniform vec2 u_res; uniform vec3 u_amb; uniform float u_gi;
  uniform float u_dark; // темнота (lamps.js): кирпич перестаёт светиться сам и виден только на свету
  // прожекторы для верха кирпичей: xy — источник (px поля со встряской), z — его радиус; xy — ось луча,
  // zw — косинусы внешнего и внутреннего края конуса; излучение
  uniform int u_ns; uniform vec3 u_sp[${MAX_TOP}]; uniform vec4 u_sd[${MAX_TOP}]; uniform vec3 u_sc[${MAX_TOP}];
  // тени в лучах (shadows.js): строка u_sha — прожектор, поперёк — тангенс угла от оси луча; r — где луч упёрся (px вдоль оси),
  // g — насколько он там перекрыт. u_sr — строка источника (меньше нуля — теней нет)
  uniform sampler2D u_sha; uniform float u_sr[${MAX_TOP}]; uniform vec2 u_su[${MAX_TOP}];
  uniform float u_solo; // светят одни прожекторы
  // блеск (R.gloss): в полированном верхе кирпича видно всё яркое вокруг — светящаяся часть прошлого кадра; nrm — куда смотрит эта
  // точка (z — к нам), hue — чем подкрашено отражение: у камня почти ничем, у металла — его цветом
  uniform sampler2D u_glow; uniform float u_gloss;
  vec3 nrm = vec3(0.0, 0.0, 1.0), hue = vec3(0.0), shine = vec3(0.0);
  vec2 wall(float row, float l, float y) { return texture(u_sha, vec2(y / (l * ${2 * AK.Shadows.SPAN}) + 0.5, row)).rg; }
  out vec4 o;
  float lum(vec3 c) { return dot(c, vec3(0.3, 0.5, 0.2)); }

  // ---- Материалы кирпичей: камень и металл ----
  // Вершина с материалом: uv.xy — точка в координатах кирпича (px; со сдвигом-сидом, чтобы кирпичи не были
  // одинаковыми), uv.z — материал. Узор привязан к кирпичу и вращается вместе с ним.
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
  bool domed() { return abs(v_uv.z - ${MAT_STONE + 1}.0) < 0.5 || abs(v_uv.z - ${MAT_METAL + 1}.0) < 0.5 || abs(v_uv.z - ${MAT_GLASS}.0) < 0.5; } // грань с выпуклостью: в v_lit.yz — она (R.faceM)
  // Что отражается в этой точке: q — на сколько px в сторону смотрит отражённый луч; у края наклон больше, и видно там лучше
  vec3 mirror(vec2 dome, vec2 q) {
    vec3 g = texture(u_glow, gl_FragCoord.xy / u_res + vec2(q.x / ${W}.0, -q.y / (${H}.0 * u_vy.x))).rgb;
    return g * smoothstep(0.9, 2.2, max(g.r, max(g.g, g.b))) * (0.35 + 0.65 * min(dot(dome, dome), 1.0)); // только огни: мяч, искры, лампы, лава; соседние кирпичи — еле-еле
  }
  vec4 material(float m) {
    bool metal = m >= ${MAT_METAL - 0.5};
    vec2 p = v_uv.xy, dx = dFdx(p), dy = dFdy(p);
    float px = max(length(dx), 1e-4);
    // На стали ту же карту вытягиваем вдоль шлифовки. Все неровности и сколы
    // читаются из одной текстуры, в том числе у вращающихся плит.
    vec4 st = texture(u_stone, p * (metal ? vec2(0.12, 3.0) : vec2(1.0)) / ${STONE_P}.0);
    vec2 g = (st.rg - 0.5) * (metal ? vec2(0.08, 0.5) : vec2(2.1)); // металл гладкий, иначе он похож на доску
    float tone = metal ? 0.72 + st.b * 0.56 : st.b * 2.0;
    vec2 gf = vec2(dot(g, dx), -dot(g, dy)) / px;
    vec3 es = edgeSd(px);
    float wear = metal ? 0.0 : clamp((0.42 - st.a) * 4.0, 0.0, 1.25);
    float sd = es.x - wear;
    float cut = smoothstep(-0.65 * px, 0.65 * px, sd);
    float x = clamp(sd / ${PILLOW}, 0.0, 1.0);

    // Полированная кромка в два ската: тёмная оправа, отражение неба сверху,
    // тонкая цветная полоска отражённого света по нижнему краю.
    vec3 n = normalize(vec3(-gf - es.yz * (1.0 - x) * 1.65, 1.0));
    if (u_gloss > 0.0) {
      nrm = n; hue = mix(vec3(1.0), v_col.rgb, metal ? 0.6 : 0.3) * cut * v_col.a;
      // верх чуть выпуклый, как у отшлифованной плитки: в нём, как в выпуклом зеркале, уменьшенная картина того, что вокруг
      vec2 dome = domed() ? v_lit.yz / ${DOME}.0 : -es.yz;
      shine = hue * mirror(dome, dome * mix(66.0, 90.0, 1.0 - x) - gf * 26.0) * smoothstep(0.0, 0.3, x);
      nrm = normalize(vec3(n.xy + dome * 0.42, n.z));
    }
    vec3 L = normalize(vec3(-0.45, -0.89, 0.9));
    float sh = clamp(dot(n, L) / L.z, 0.23, 1.45);
    float face = dot(es.yz, vec2(0.45, 0.89));
    float lip = 1.0 - smoothstep(0.04, 0.28, abs(x - 0.43));
    float spec = max(dot(n, normalize(L + vec3(0,0,1))), 0.0);
    spec *= spec; spec *= spec; spec *= spec; spec *= spec; spec *= spec;
    vec3 paint = v_col.rgb * tone * sh * mix(vec3(0.57,0.68,0.96), vec3(1.12,1.08,1.05), smoothstep(0.38,1.1,sh));
    paint += lip * (max(face,0.0) * vec3(0.62,0.76,0.91) + max(-face,0.0) * v_col.rgb * 0.72);
    paint += spec * (metal ? vec3(0.95) : 0.31 + v_col.rgb * 0.32);
    paint *= mix(0.16, 1.0, smoothstep(0.0, 0.3, x));
    return vec4(paint, v_col.a) * cut;
  }
  // Прямой свет прожекторов на верх кирпича. На пол свет считают каскады, и кирпич его заслоняет; но лампы
  // висят выше кирпичей, так что на их верх свет попадает, и друг от друга кирпичи его не загораживают.
  // Считаем, как каскады на полу: диск источника виден под долей направлений ≈ r / πD, — только расстояние
  // берём с высотой лампы над кирпичом и света даём меньше (TOP_K): кирпичи светлее пола и иначе выгорают
  // до белого. n — нормаль фаски (0 — сама грань): обращённая к лампе светлее.
  // Лампа поднята над стеной на RISE и светит сверху вниз, как прожектор на сцене: сколько от неё достаётся точке в d px от неё.
  // s — куда смотрит (xy) и косинусы края и середины луча, t — косинус и синус наклона. Дальний конец пятна сходит на нет
  float raised(vec2 d, vec4 s, vec2 t) {
    float D = sqrt(dot(d, d) + ${RISE * RISE}.0);
    return smoothstep(s.z, s.w, (dot(d, s.xy) * t.x + ${RISE}.0 * t.y) / D) * ${RISE}.0 / (t.y * D) * (1.0 - smoothstep(360.0, 530.0, D));
  }
  vec3 topLight(vec2 p, vec2 n) {
    vec3 s = vec3(0.0);
    for (int i = 0; i < u_ns; i++) {
      vec2 d = p - u_sp[i].xy;
      float D = max(length(d), 1e-3);
      bool up = u_su[i].y > 0.0;
      float cone = up ? raised(d, u_sd[i], u_su[i]) : u_sd[i].z < -1.0 ? 1.0 : smoothstep(u_sd[i].z, u_sd[i].w, dot(d / D, u_sd[i].xy)); // ниже −1 — светит во все стороны
      if (cone <= 0.0) continue;
      float k = up ? cone * 0.018 : cone * ${TOP_K / Math.PI} * u_sp[i].z / sqrt(D * D + ${TOP_H * TOP_H}.0) * (0.45 + 0.55 * smoothstep(0.0, 110.0, D)); // вплотную к лампе свет скользит вдоль грани
      if (n != vec2(0.0)) k *= clamp(0.7 - 0.6 * dot(n, d / D), 0.1, 1.3);
      if (u_sr[i] >= 0.0) { // чем глубже за краем, обращённым к лампе, тем темнее: у тела есть светлый бок и тёмный
        float l = dot(d, u_sd[i].xy);
        vec2 w = wall(u_sr[i], max(l, 1.0), u_sd[i].x * d.y - u_sd[i].y * d.x);
        k *= 1.0 - 0.72 * w.g * (1.0 - exp(-max(l - w.r - 8.0, 0.0) / 60.0));
      }
      s += u_sc[i] * k;
      if (u_gloss > 0.0) { // блик лампы: там, где камень наклонён ровно так, что она в нём отражается
        float b = max(dot(nrm, normalize(normalize(vec3(-d, 90.0 + 0.7 * D)) + vec3(0.0, 0.0, 1.0))), 0.0);
        b *= b; b *= b; b *= b; b *= b; b *= b; b *= b;
        float c = b * b; c *= c; // мягкое пятно и в нём — острая искра
        vec3 e = u_sc[i] * k * (b * 6.0 + c * c * 16.0) * (u_sd[i].z < -1.0 ? 2.2 : up ? 0.38 : 1.0); // мяч — ярче ламп: он тут главный
        shine += hue * e / (1.0 + lum(e));
      }
    }
    return s;
  }
  // ---- Капсула взрывного кирпича (charge.js) ----
  // uv.xy — точка от центра (px), v_edge — половины сторон и запуск (0 — в покое, 1 — взрыв), v_col — время, сдвиг цикла, –, плотность
  vec3 glow = vec3(0.0); // свет, которому освещение не нужно
  vec3 hot(float f) { f /= 1.0 + 0.1 * f; float h = sqrt(f); return vec3(1.25 * mix(h, f, 0.8), 0.31 * f * (h + f), 0.2 * f * f * f); }
  vec4 cell() {
    const vec3 AMBER = vec3(1.0, 0.47, 0.04);
    vec2 p = v_uv.xy, b = v_edge.xy;
    float heat = v_edge.z, t = v_col.r, px = max(length(dFdx(p)), 1e-3), r = length(p), side = atan(p.x, -p.y) / ${Math.PI};
    bool bar = b.x > b.y * ${AK.Charge.LONG};
    float R = b.y * (bar ? 0.86 : 0.6), rc = bar ? 3.0 : b.y;
    vec2 q = abs(p) - b + rc;
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rc, cut = clamp(0.5 - d / px, 0.0, 1.0);
    // u — путь огонька: 1 — конец капсулы (у круглой — верх), 0 — ядро (у круглой — низ); way — сколько это px
    float u = bar ? clamp((abs(p.x) - R) / (b.x - R), 0.0, 1.0) : 1.0 - abs(side), way = bar ? b.x - R : ${Math.PI} * r;
    float n = bar ? (abs(p.x) - 0.8 * abs(p.y)) / 7.6 : side * 5.0 + 0.5, aa = 1.6 * px / (bar ? 7.6 : 0.63 * r);
    float st = smoothstep(0.5 - aa, 0.5 + aa, abs(fract(n) - 0.5) * 2.0);
    vec3 paint = mix(vec3(0.04, 0.036, 0.045), AMBER * vec3(0.92, 0.95, 1.0), st) * (0.5 + 0.5 * smoothstep(0.0, 2.6, -d));
    // в покое: огонёк бежит к ядру, и оно вздрагивает
    float c = fract(t / ${AK.Charge.LOOP} + v_col.g), run = u - 1.0 + c / ${AK.Charge.RUN};
    float kick = c > ${AK.Charge.RUN} ? exp((${AK.Charge.RUN} - c) * 8.0) : 0.0, still = step(heat, 0.0);
    glow = AMBER * st * (0.1 + still * 1.1 * exp(-run * run * 22.0) * step(c, 0.55));
    if (heat > 0.0) {
      // запущена: позади огня угли, впереди шевроны мигают, на границе — белое пламя
      float f = 1.0 - heat, gone = smoothstep(f - 0.03, f + 0.03, u), dist = abs(u - f) * way;
      paint *= 1.0 - 0.8 * gone;
      glow = AMBER * st * mix(0.16 + 0.16 * sin(t * 45.0), 0.0, gone) + gone * vec3(0.42, 0.045, 0.008) * (0.25 + 0.75 * st);
      glow += (vec3(0.9, 0.5, 0.12) * exp(-dist * 0.42) + vec3(0.5, 0.55, 0.4) * exp(-dist * dist * 0.35)) * (0.85 + 0.15 * sin(t * 70.0 + p.y));
    }
    // ядро: шар плазмы под стеклом в стальной оправе
    float in1 = clamp(0.5 - (r - R) / px, 0.0, 1.0), rim = clamp(0.5 - (r - R - 1.5) / px, 0.0, 1.0);
    paint = mix(paint, vec3(0.42, 0.44, 0.5) * (0.65 + 0.6 * dot(p / max(r, 1e-3), vec2(-0.45, -0.89))), rim);
    glow *= 1.0 - rim;
    if (in1 > 0.0) {
      vec2 e = p / R;
      float z = sqrt(max(0.0, 1.0 - dot(e, e))), a = t * 0.6 + v_col.g * 6.28, tt = t * 1.5 + heat * 14.0 + v_col.g * 40.0;
      vec2 w = mat2(cos(a), sin(a), -sin(a), cos(a)) * e * (1.45 - 0.45 * z) * 1.9;
      for (float i = 0.0; i < 3.0; i++) w += 0.6 * sin(w.yx * vec2(1.9, 2.3) + vec2(tt, -0.8 * tt) + i * 1.7);
      float v = 0.5 + 0.5 * sin(w.x * 1.6 + w.y * 1.3), vein = 1.0 - abs(2.0 * v - 1.0);
      float T = (0.16 + 1.25 * v * v + 0.8 * vein * vein * vein) * (0.4 + 0.75 * z) * (0.95 + 1.3 * kick * still + 0.9 * heat * heat);
      T += (kick * still * 1.4 + 1.5 * heat * heat) * z * z * z * z;
      vec3 g = hot(T) + smoothstep(0.34, 0.0, length((e - vec2(-0.36, -0.46)) * vec2(0.8, 1.3))) * vec3(0.4, 0.36, 0.32);
      paint = mix(paint, vec3(0.012, 0.004, 0.003), in1);
      glow += in1 * g;
    }
    glow += pow(heat, 9.0) * vec3(1.1, 0.75, 0.4);
    float k = cut * v_col.a;
    glow *= k;
    return vec4(paint * (u_gi > 0.5 ? 1.0 : 0.65), 1.0) * k;
  }
  // Дымка в луче лампы (R.beam): v_uv.xy — px от середины стекла, ось луча — x; v_edge — насколько луч расходится, длина и сдвиг струй.
  // Начинается во всё стекло; у стекла край чёткий, дальше тает. Внутри медленно ходят струи, как свет в мутной воде.
  vec4 haze() {
    vec2 p = v_uv.xy;
    float d = length(p), a = p.y / (p.x * v_edge.x + ${GLASS}.0), n = d / v_edge.y, u = 1.0 - n;
    if (u <= 0.0 || abs(a) >= 1.0) return vec4(0.0);
    float k = 1.0 - a * a, q = a * v_edge.x * 9.0, s = v_edge.z;
    k = mix(1.0 - smoothstep(0.72, 1.0, abs(a)), k * k, smoothstep(0.0, 170.0, p.x)) * u * u * (1.0 + 0.6 * n) * (0.55 + (u_gloss > 0.0 ? 0.25 : 0.9) * exp(-d / 70.0));
    k *= 1.0 + smoothstep(20.0, 120.0, d) * (0.2 * sin(q + s) + 0.14 * sin(q * 2.3 - s * 1.7 + 1.0));
    float row = floor((v_uv.z - ${HAZE}.0) * 32.0 + 0.5); // R.beam: номер полоски теней плюс один
    if (row > 0.5) { // за кирпичом в луче темно; край тени чуть колышется, как всё в воде
      vec2 w = wall((row - 0.5) / ${AK.Shadows.ROWS}.0, max(p.x, 1.0), p.y + 0.007 * p.x * sin(p.x * 0.03 - s * 2.4));
      k *= 1.0 - 0.92 * w.g * smoothstep(-6.0, 14.0, p.x - w.r);
    }
    return v_col * k;
  }
  // Прожектор (R.spot): в картинке 8 × 6 клеток, сверху корпус, на три ряда ниже — тот же кадр, где горит только лампа. v_edge.x —
  // кадр, между соседними переход плавный; v_edge.y — насколько светел корпус; v_col — цвет лампы. Где ярко, добела
  vec4 spot() {
    float n = floor(v_edge.x), k = v_edge.x - n;
    vec2 a = (vec2(mod(n, 8.0), floor(n / 8.0)) + v_uv.xy) / vec2(8.0, 6.0), b = (vec2(mod(n + 1.0, 8.0), floor((n + 1.0) / 8.0)) + v_uv.xy) / vec2(8.0, 6.0);
    vec4 body = mix(texture(u_spot, a), texture(u_spot, b), k);
    vec3 fire = mix(texture(u_spot, a + vec2(0.0, 0.5)).rgb, texture(u_spot, b + vec2(0.0, 0.5)).rgb, k) * 1.5;
    float e = max(v_col.r, max(v_col.g, v_col.b)), w = clamp((max(fire.r, max(fire.g, fire.b)) * e - 0.6) * 0.6, 0.0, 0.62);
    return vec4(body.rgb * v_edge.y + fire * mix(v_col.rgb, vec3(e), w), body.a);
  }
  #ifdef MEAT
${AK.FleshGL.LIB}
  #endif
  vec4 shape() {
    float m = v_uv.z;
    if (m < 0.5) return v_col;
    if (abs(m - ${POOL}.0) < 0.5) return v_col * raised(v_uv.xy, vec4(1.0, 0.0, v_edge.z, 1.0), v_edge.xy);
    #ifdef MEAT
    if (m > 999.5) return organ(m);
    #else
    if (m > 999.5) { float k = clamp(0.5 + (1.0 - length(v_edge.xy)) / max(fwidth(length(v_edge.xy)), 1e-4), 0.0, 1.0); return vec4((m < 1000.5 || m > 1003.5 ? v_col.rgb : vec3(0.22, 0.42, 0.12)) * (1.1 - 0.7 * dot(v_edge.xy, v_edge.xy)), 1.0) * k; } // плоть, пока её программа не приехала
    if (m > ${CELL - 0.5}) return cell();
    if (abs(m - ${HAZE}.0) < 0.5) return haze();
    if (abs(m - ${SPOT}.0) < 0.5) return spot();
    if (abs(m - ${MAT_GLASS}.0) < 0.5) { // гладкое, без узора (стекло, кристалл, призрак): отражает всё, что вокруг, как есть
      nrm = normalize(vec3(v_lit.yz * ${(0.42 / 7).toFixed(3)}, 1.0)); hue = vec3(min(v_col.a * 4.0, 1.0));
      shine = hue * mirror(v_lit.yz / ${DOME}.0, v_lit.yz * ${(66 / 7).toFixed(2)});
      return v_col;
    }
    if (m > ${MAT_STONE - 0.5}) return material(m);
    #endif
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
      vec2 fc = gl_FragCoord.xy / u_res; fc.y = fc.y * u_vy.x + u_vy.y; // доли поля; ниже него y меньше нуля
      #ifdef MEAT
      vec2 off = lean * 7.0;
      #else
      vec2 off = u_gloss > 0.0 && domed() ? vec2(0.0) : v_lit.yz;
      #endif
      vec2 uv = fc + vec2(off.x, -off.y) / vec2(${W}.0, ${H}.0);
      vec3 Lc = texture(u_light, uv).rgb;
      // Фаска (задано смещение наружу): светлее та, что обращена к свету, темнее — отвёрнутая. Откуда свет —
      // по градиенту освещённости, насколько он направленный — по его величине относительно самого света.
      if (off != vec2(0.0)) {
        vec2 e = 3.0 / vec2(textureSize(u_light, 0));
        vec2 gd = vec2(lum(texture(u_light, uv + vec2(e.x, 0.0)).rgb) - lum(texture(u_light, uv - vec2(e.x, 0.0)).rgb),
                       lum(texture(u_light, uv - vec2(0.0, e.y)).rgb) - lum(texture(u_light, uv + vec2(0.0, e.y)).rgb));
        float gm = length(gd);
        float dk = clamp(gm / (lum(Lc) + 0.03) * 4.0, 0.0, 1.0);
        if (gm > 1e-6) Lc *= 1.0 + 0.75 * dot(normalize(off), gd / gm) * dk;
      }
      if (v_lit.w > 0.0) {
        vec2 p = vec2(fc.x, 1.0 - fc.y) * vec2(${W}.0, ${H}.0);
        Lc += topLight(p, off != vec2(0.0) ? normalize(off) : vec2(0.0)) * v_lit.w;
      }
      if (fc.y < 0.0) Lc = Lc * exp(fc.y * 7.0) + vec3(0.16, 0.42, 0.50) * min(-fc.y * 8.0, 1.0); // в глубине под полем — свой свет
      vec3 L = u_amb + Lc;
      bool gloss = u_gloss > 0.0 && hue != vec3(0.0);
      L /= 1.0 + (gloss ? 0.16 + 0.75 * lum(L) : 0.06) * L; // мягкий предел у самого источника; у полированного камня — ниже: яркое место в нём — блик
      if (u_solo > 0.0) { // в темноте лучи ярче, и там, где их сошлось несколько, камень выгорал бы: у света — потолок, цвет его тот же
        float m = max(L.r, max(L.g, L.b));
        L *= mix(1.0, ${LIM_TOP} * (1.0 - exp(-m * ${LIM_RISE})) / max(m, 1e-4), u_solo);
      }
      c.rgb *= mix(vec3(1.0 - 0.93 * u_dark * smoothstep(-0.05, 0.06, fc.y)), L, v_lit.x); // под водой темноты нет: рыбок видно
      if (u_gloss > 0.0) { shine /= 1.0 + 0.8 * lum(shine); c.rgb += shine * (1.0 - 0.6 * min(lum(c.rgb), 1.0)); }
    }
    c.rgb += glow;
    #ifdef MEAT
    if (u_won * u_sunk > 0.5) c = sunk(c);
    #endif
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
  uniform float u_dark; // темнота (lamps.js): картина гаснет, свет ложится на пол как прежде
  uniform float u_solo; // светят одни прожекторы: картину видно только там, куда они попали
  uniform vec2 u_vy; // доля холста по y → доля поля: на телефоне холст выше поля (R.field)
  // Под полем (deep.js): u_deep — y дна, есть ли глубина, насколько проступила картина; u_reef — картина дна, u_reefm — маска (tools/reef.cjs)
  uniform vec3 u_deep; uniform sampler2D u_reef, u_reefm;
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
  uniform vec3 u_skin; uniform vec3 u_hlamp; // оттенок обшивки и цвет ходовых огней: у каждого корабля свои (fleet.js)
  float lum(vec3 c) { return dot(c, vec3(0.3, 0.5, 0.2)); }
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
  }
  uniform sampler2D u_sky; uniform vec4 u_skyr; // какая часть панорамы в текстуре: x, y, ширина, высота в долях
  uniform float u_skyl; // уровень мип-карты: панорама подробнее, чем нужно полю
  // Свет на полу. Карта света мельче экрана в несколько раз, и простая линейная выборка оставляет в ней видимую клетку с
  // изломами по краям; кубический сплайн — гладкий. Четыре линейные выборки вместо шестнадцати точечных.
  vec3 smoothLight(vec2 uv) {
    vec2 n = vec2(textureSize(u_light, 0)), p = uv * n - 0.5, i = floor(p), f = p - i, g = 1.0 - f;
    vec2 a = g * g * g / 6.0, d = f * f * f / 6.0, b = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f), c = 1.0 - a - b - d;
    vec2 s0 = a + b, s1 = c + d, t0 = (i - 0.5 + b / s0) / n, t1 = (i + 1.5 + d / s1) / n;
    return (textureLod(u_light, t0, 0.0).rgb * s0.x + textureLod(u_light, vec2(t1.x, t0.y), 0.0).rgb * s1.x) * s0.y
      + (textureLod(u_light, vec2(t0.x, t1.y), 0.0).rgb * s0.x + textureLod(u_light, t1, 0.0).rgb * s1.x) * s1.y;
  }
  // Одни прожекторы светят ярче, и у самой лампы облака выгорали бы пятном — там свет придерживаем
  vec3 shine(vec3 l, float k) { return l / (1.0 + u_solo * k * max(l.r, max(l.g, l.b))); }
  // мягкое плечо: тёмные и средние тона как есть, яркие плавно упираются в потолок
  vec3 shoulder(vec3 col) {
    float l = lum(col), kn = 0.2, mx = 0.55;
    return l > kn ? col * (kn + (mx - kn) * (1.0 - exp(-(l - kn) / (mx - kn)))) / l : col;
  }
  // Панорама за игровым полем. Центральная часть тише краёв, чтобы даже
  // на гребне волны были видны мяч и осколки. Преломление воды сдвигает p.
  #ifdef HALL
  // Бальный зал (disco-gl.js): снимок под живым светом. Вода стоит в зале по самую ракетку: сверху видна её гладь, а в разрезе —
  // затопленный низ
  float ripple(vec2 q) { return vn(q) * 0.65 + vn(q * 2.3 + 7.0) * 0.35; }
  // Гладь: луч глаза падает на воду в точке w и отражается в стены и окна
  vec3 pool(vec2 p, vec3 below) {
    vec2 q = vec2(p.x - C.x, C.y - p.y) / 100.0;
    float s = -5.7 / min(q.y, -0.1), t = u_time;
    vec3 w = vec3(q.x * s, -5.7, 16.0 - 16.0 * s), d = normalize(vec3(q, -16.0));
    vec2 g = vec2(w.x * 1.5, w.z * 1.0), e = vec2(0.22, 0.0);
    float a = ripple(g + t * vec2(0.22, 0.13));
    vec2 n = vec2(ripple(g + e.xy + t * vec2(0.22, 0.13)) - a, ripple(g + e.yx + t * vec2(0.22, 0.13)) - a) * vec2(0.10, 0.16);
    vec3 r = reflect(d, normalize(vec3(n.x, 1.0, n.y)));
    r.y = abs(r.y); r.z = -abs(r.z);
    float k = min(min((r.x > 0.0 ? 5.0 - w.x : 5.0 + w.x) / max(abs(r.x), 1e-3), (2.5 + 5.7) / r.y), (-8.0 - w.z) / r.z);
    float o; vec3 c = hall(toField(w + r * max(k, 0.0)), 1.0, vec3(0.0), o);
    float f = 0.10 + 0.90 * pow(1.0 + d.y * 1.0 - abs(n.y) * 0.5, 5.0); // чем положе взгляд, тем зеркальнее
    return below * vec3(0.30, 0.52, 0.56) * (1.0 - f) + c * (0.35 + 0.65 * f) + vec3(0.002, 0.010, 0.014);
  }
  vec3 floorBase(vec2 p, vec2 uv) {
    vec2 d = p - u_hlens.xy;
    p -= d * min(u_hlens.z / max(dot(d, d), 900.0), 3.0);
    vec3 add = u_gi > 0.5 ? smoothLight(uv) * 0.05 : vec3(0.02);
    float wet, lod = max(0.0, log2(1.6 * 720.0 / u_res.x));
    vec3 c = hall(p, lod, add, wet);
    if (wet > 0.01) c = mix(c, pool(p, c), wet);
    return shoulder(c);
  }
  #else
  vec3 floorBase(vec2 p, vec2 uv) {
    float up = u_vy.y + u_vy.x; // верх холста: картина неба растянута до него
    vec2 q = vec2(p.x / 720.0, 1.0 - (1.0 - p.y / 960.0) / up);
    vec3 art = textureLod(u_sky, (vec2(0.25 + 0.5 * q.x, q.y * 0.96) - u_skyr.xy) / u_skyr.zw, u_skyl).rgb;
    vec3 col = art * vec3(0.37, 0.49, 0.62) + vec3(0.005, 0.017, 0.053) + 0.013 * u_c1;
    float s = h21(floor(p * 0.5));
    float tw = 0.6 + 0.4 * sin(u_time * 2.0 + s * 40.0);
    col += vec3(0.5, 0.8, 1.0) * step(0.9988, s) * tw * 0.38;
    col *= 1.0 - 0.86 * u_dark;
    if (u_gi > 0.5) col += shoulder(shine(smoothLight(uv), 0.8) * (mix(0.105, 0.045, u_solo) + (0.18 + 0.44 * u_solo) * art));
    return col;
  }
  #endif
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
    vec3 alb = vec3(0.055, 0.116, 0.21) * (0.76 + 0.44 * h) * u_skin;
    float lo = 1.0 - smoothstep(2.0, 6.0, min(f.x, f.y));
    float hi = 1.0 - smoothstep(2.0, 6.0, min(90.0 - f.x, 60.0 - f.y));
    alb *= 1.0 + 0.45 * lo - 0.35 * hi;
    alb *= 1.0 - 0.75 * (1.0 - smoothstep(0.8, 2.0, min(e.x, e.y)));
    alb += vec3(0.045, 0.075, 0.11) * (1.0 - smoothstep(1.0, 2.0, length(e - vec2(6.0))));
    if (h > 0.78 && h < 0.86 && e.x > 14.0 && e.y > 12.0) alb *= 1.0 - 0.5 * step(0.5, fract(f.y / 5.0));
    float rx = abs(mod(p.x - 120.0, 240.0) - 120.0);
    alb = mix(alb, vec3(0.019, 0.048, 0.088) * (1.0 + 0.7 * (1.0 - rx / 8.0)), 1.0 - smoothstep(7.0, 8.5, rx));
    vec3 em = vec3(0.0);
    vec3 lampC = mix(u_hlamp, vec3(1.0, 0.12, 0.1), alarm);
    // ходовые огни
    float ly = mod(q.y, 240.0) - 120.0;
    if (abs(ly) < 5.0) {
      float li = floor(p.x / 30.0), lx = mod(p.x, 30.0) - 15.0;
      float run = pow(0.501 + 0.499 * sin(li * 0.7 - t * (4.0 + 6.0 * alarm) + floor(q.y / 240.0) * 1.3), 6.0);
      float lamp = 1.0 - smoothstep(1.8, 3.2, length(vec2(lx, ly)));
      alb *= 0.55;
      em += lampC * lamp * (0.12 + 0.9 * run) * alive;
    }
    // иллюминаторы
    if (h > 0.93) {
      float pr = length(f - vec2(45.0, 30.0));
      float glass = 1.0 - smoothstep(8.5, 9.5, pr), ring = 1.0 - smoothstep(11.5, 12.5, pr) - glass;
      alb = mix(alb, vec3(0.11, 0.17, 0.24), ring) * (1.0 - glass);
      em += (vec3(1.0, 0.45, 0.14) * (0.23 + 0.13 * h21(cell + 3.1)) * smoothstep(0.4,1.7,abs(f.x - 45.0)) * alive + vec3(0.015, 0.02, 0.03)) * glass;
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
    if (db < 18.0) {
      float slat = step(0.5, fract((abs(p.x - 360.0) + db) / 26.0));
      alb = mix(vec3(0.025,0.046,0.085), vec3(0.37,0.16,0.06), slat * step(5.0, db) * step(db, 15.0));
      em += lampC * alive * (1.0 - smoothstep(0.5, 2.0, abs(db - 2.5))) * 0.66;
    }
    vec3 col = u_gi > 0.5 ? shoulder(alb * (u_amb + shine(textureLod(u_light, uv, 0.0).rgb, 0.25)) * 1.6) : alb * 0.75;
    col = col * (alive > 0.5 ? 1.0 : 0.6) + em;
    float m = smoothstep(ty - 1.0, ty + 1.0, p.y) * (1.0 - smoothstep(bot - 1.0, bot + 1.0, p.y));
    return vec4(col, m);
  }
  // Тяжёлое — корпус, пол, толща — зовётся в программе по одному разу, а что именно считать, выбирают до вызова: компилятор
  // Windows (Direct3D) вставляет каждый вызов целиком, и вчетверо больше вызовов — вчетверо дольше ждать, секундами
  vec3 floorAt(vec2 p, vec2 uv) {
    #ifndef HALL
    vec4 hc = vec4(0.0);
    if (u_shipA.x > 0.5) {
      bool whole = p.y > u_shipA.z - 2.0 && p.y < u_shipA.w + 2.0;
      vec4 h = whole ? vec4(u_shipA.zw, 1.0, u_shipC.y) : vec4(u_shipB.zw, 0.0, u_shipC.y - 1.0);
      if (u_shipC.w > 0.5) { if (whole && p.y > h.x + 74.0 && p.y < h.y - 34.0) return vec3(0.0); } // здесь всё закроет живой корпус
      else if (whole || h.y > h.x && p.y > h.x - 2.0 && p.y < h.y + 2.0) hc = hullAt(p, uv, h.x, h.y, h.z, h.w);
    }
    if (hc.a < 1.0) hc.rgb = mix(floorBase(p, uv), hc.rgb, hc.a);
    return hc.rgb;
    #else
    return floorBase(p, uv);
    #endif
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
  vec3 lightAt(vec2 uv) { return u_gi > 0.5 ? u_amb + textureLod(u_light, uv, 0.0).rgb : vec3(0.1) + u_c2 * 0.06; }
  // Рябь в точке поля wf, на d px ниже кромки: наклон воды, кривизна, пена
  vec4 waveAt(vec2 wf, float d) {
    float t = u_time;
    vec2 tuv = (wf - u_wg.xy) / u_wg.zw, tx = 1.0 / vec2(textureSize(u_wtex, 0));
    vec2 c0 = textureLod(u_wtex, tuv, 0.0).rg;
    float hl = textureLod(u_wtex, tuv - vec2(tx.x, 0.0), 0.0).r, hr = textureLod(u_wtex, tuv + vec2(tx.x, 0.0), 0.0).r;
    float hu = textureLod(u_wtex, tuv - vec2(0.0, tx.y), 0.0).r, hd = textureLod(u_wtex, tuv + vec2(0.0, tx.y), 0.0).r;
    vec2 grad = vec2(hr - hl, hd - hu) / (2.0 * u_wg.z * tx.x);
    float lap = hl + hr + hu + hd - 4.0 * c0.r;
    // лёгкое медленное колыхание — чтобы вода жила и в покое
    vec2 wind = vec2(sin(wf.y * 0.07 + t * 0.7 + 2.0 * sin(wf.x * 0.019 + t * 0.15)),
                     cos(wf.x * 0.06 - t * 0.6 + 2.0 * sin(wf.y * 0.027 - t * 0.12)));
    return vec4(normalize(vec3(-(grad * 0.7 + wind * 0.012) * smoothstep(0.0, 12.0, d), 1.0)).xy, lap, c0.g); // у самой кромки слой тонкий
  }
  // Вода там же: w — её рябь, fl — дно под ней, сдвинутое преломлением на off
  vec3 waterAt(vec2 wf, float d, vec4 w, vec2 off, vec3 fl, vec2 uv) {
    float t = u_time, sh = smoothstep(0.0, 12.0, d), dep = d * 0.35;
    // каустика: рябь собирает свет под гребнями, в покое по дну медленно ползут бледные прожилки
    float caus = (caustic(wf + off, t * 0.45) * 0.22 + clamp(-w.z * 0.2, -0.15, 0.35)) * smoothstep(2.0, 30.0, d);
    fl *= 1.0 + caus;
    if (u_gi < 0.5) fl += caus * vec3(0.015, 0.04, 0.05);
    // толща: красное гаснет быстрее, и вода становится бирюзовой; свет в ней рассеивается
    vec3 Lw = lightAt(uv);
    vec3 tr = exp(-vec3(0.05, 0.016, 0.012) * dep);
    vec3 col = fl * tr + vec3(0.08, 0.32, 0.4) * (Lw + 0.05) * (1.0 - tr);
    if (u_gi > 0.5) col = shoulder(col);
    // отражение зала: склон ряби, обращённый к условному свету (вверх-влево, как у фасок кирпичей), чуть светлее,
    // отвёрнутый — темнее; так круги и след видны, но без бликов
    float facing = dot(w.xy, vec2(-0.45, -0.89));
    col += vec3(0.06, 0.12, 0.14) * clamp(facing * 2.0, -0.2, 0.5) * sh + vec3(0.0, 0.025, 0.035) * sh;
    // пена — у кромки и там, где были всплески; шум рвёт её на клочья
    float nz = vn(wf * 0.18 + vec2(t * 0.6, -t * 0.4)) * 0.6 + vn(wf * 0.45 - t * 0.9) * 0.4;
    float fv = smoothstep(0.35, 0.75, (w.w * 0.9 + exp(-d / 3.5)) * (0.55 + 0.9 * nz));
    col = mix(col, vec3(0.8, 0.92, 1.0) * (Lw * 1.2 + 0.14 * (1.0 - 0.8 * u_dark)), fv * 0.85);
    return col;
  }
  // Мокрый пол выше кромки: темнее и чуть синее; полоса, откуда вода ушла, сохнет постепенно
  vec3 wetFloor(vec3 col, vec2 wf, float d) {
    float w = max(smoothstep(-16.0, 0.0, d), 0.7 * smoothstep(u_wet - 6.0, u_wet + 6.0, wf.y));
    return col * (1.0 - 0.35 * w) + vec3(0.0, 0.004, 0.006) * w;
  }
  // Глубина под полем: картина рифа, прижатая к низу экрана. Водоросли и веера качаются, по дну и кораллам бегут
  // блики, сверху падают косые лучи; у поля воду подсвечивают закат, мяч и взрывы. w — точка поля, y больше 960.
  #ifdef HALL
  vec3 deepAt(vec2 w, vec2 uv) { // затопленный низ зала
    float t = u_time, dn = w.y - 960.0, wet;
    vec2 q = w + vec2(2.6 * sin(w.y * 0.021 + t * 0.9) + 1.4 * sin(w.y * 0.05 - t * 1.4), 1.6 * sin(w.x * 0.03 + t * 0.8));
    vec3 c = hall(q, 0.0, u_gi > 0.5 ? textureLod(u_light, vec2(uv.x, 0.012), 0.0).rgb * exp(-dn / 130.0) * 0.10 : vec3(0.0), wet);
    c *= vec3(0.34, 0.72, 0.80) * (1.0 + 0.55 * (caustic(vec2(w.x * 1.4, dn * 2.0), t * 0.7) - 0.12));
    float x = w.x + dn * 0.3 + 6.0 * sin(dn * 0.02 + t * 0.5), ray = vn(vec2(x * 0.018 + t * 0.04, t * 0.09)) * 0.65 + vn(vec2(x * 0.05 - t * 0.07, 7.0 + t * 0.15)) * 0.35;
    c += vec3(0.02, 0.11, 0.13) * (0.35 + smoothstep(0.42, 0.9, ray)) * exp(-dn / 260.0) * (0.35 + u_csea * 0.6 + u_cball * 0.7);
    return shoulder(c) + (h21(gl_FragCoord.xy) - 0.5) / 200.0;
  }
  #else
  vec3 deepAt(vec2 w, vec2 uv) {
    float t = u_time, up = u_deep.x - w.y, dn = w.y - 960.0;
    vec2 q = vec2(w.x / 720.0, 1.0 - max(up, 1.0) / 640.0);
    float sway = textureLod(u_reefm, q, 3.0).r;
    q.x += sway * (0.013 * sin(t * 0.8 + up * 0.016 + w.x * 0.004) + 0.005 * sin(t * 1.9 + up * 0.045 + w.x * 0.02));
    vec3 art = textureLod(u_reef, q, 0.0).rgb, mk = textureLod(u_reefm, q, 0.0).rgb * u_deep.z;
    art = mix(vec3(0.010, 0.075, 0.125), art, u_deep.z);
    vec3 c = art * 1.12 * (1.0 - 0.6 * u_dark);
    float ca = caustic(vec2(w.x * 1.5, up * (up < 60.0 ? 4.0 : 1.6)), t * 0.8);
    c *= 1.0 + mk.g * (ca * 2.6 - 0.22);
    c += art * mk.b * (0.35 + 0.35 * sin(t * 1.4 + w.x * 0.021 + up * 0.03));
    float x = w.x + dn * 0.42 + min(dn * 0.12, 11.0) * (sin(dn * 0.019 + t * 0.6 + w.x * 0.009) + 0.4 * sin(dn * 0.047 - t * 0.9)), ray = vn(vec2(x * 0.021 + t * 0.05, t * 0.11)) * 0.65 + vn(vec2(x * 0.06 - t * 0.08, 7.0 + t * 0.17)) * 0.35;
    float far = u_deep.x - 960.0, open = mix(0.45, 1.0, smoothstep(120.0, 420.0, far)); // узкую полоску дымка не застилает
    c += vec3(0.07, 0.25, 0.28) * smoothstep(0.42, 0.9, ray) * exp(-dn / (90.0 + 0.45 * far)) * (0.55 + 0.45 * smoothstep(0.0, 60.0, up)) * open;
    c += textureLod(u_sky, (vec2(0.25 + 0.5 * uv.x, 0.90) - u_skyr.xy) / u_skyr.zw, u_skyl + 5.0).rgb * vec3(0.42, 0.40, 0.44) * exp(-dn / 75.0) * open;
    if (u_gi > 0.5) { // свет игры доходит и сюда
      vec3 Lc = textureLod(u_light, vec2(uv.x, 0.012), 0.0).rgb * exp(-dn / 95.0);
      c = c * (1.0 + 0.9 * Lc) + vec3(0.02, 0.07, 0.085) * Lc;
    }
    return shoulder(c * 1.05) + (h21(gl_FragCoord.xy) - 0.5) / 200.0; // крупинка шума прячет ступени градиента
  }
  #endif
  vec3 fieldAt(vec2 sp, vec2 uv) {
    vec2 p = sp + u_shake * 0.35, wf = sp - u_shake, off = vec2(0.0); // пол — с параллаксом; поле — там же, где ракетка и мяч
    float d = -1e4, hd = 1e4;                                // на сколько мы ниже кромки воды и далеко ли борт ракетки
    vec4 w = vec4(0.0);
    if (u_won > 0.5) {
      d = wf.y - shoreAt(wf.x);
      // у борта ракетки вода взбирается на него — кромка изгибается к корпусу (мениск)
      if (u_hull.w > 0.0) {
        hd = hullDist(wf);
        float side = clamp((wf.x - u_hull.x) / (u_hull.z + u_hull.w), -1.0, 1.0);
        d += u_hullm.x * max(1.0 + side * u_hullm.y, 0.2) * exp(-max(hd, 0.0) / 4.5);
      }
      if (d > -1.0) w = waveAt(wf, d);
      off = w.xy * min(d * 0.35, 30.0) * 1.2;                // пол наклонён: слой толще с глубиной, и дно смещается сильнее
    }
    vec3 fl = floorAt(p + off, uv + vec2(off.x, -off.y) / vec2(720.0, 960.0)), col = fl; // у кромки вода дно ещё не сдвигает: пол один на двоих
    if (u_won > 0.5 && d < 1.0 && (d > -16.0 || wf.y > u_wet - 6.0)) col = wetFloor(col, wf, d);
    if (d > -1.0) {
      vec3 wc = waterAt(wf, d, w, off, fl, uv);
      // корпус заслоняет свет: в толще под ним мягкая тень (свет сверху-слева), у самого борта вода темнее
      if (u_hull.w > 0.0) {
        float shade = 0.28 * (1.0 - smoothstep(-6.0, 9.0, hullDist(wf - vec2(3.0, 7.0)))) + 0.2 * exp(-max(hd, 0.0) / 5.0);
        wc *= 1.0 - shade * smoothstep(2.0, 8.0, d);
      }
      col = mix(col, wc, smoothstep(-1.0, 1.0, d));
    }
    return col;
  }
  void main() {
    vec2 uv = gl_FragCoord.xy / u_res; uv.y = uv.y * u_vy.x + u_vy.y;
    vec2 sp = vec2(uv.x * 720.0, (1.0 - uv.y) * 960.0); // точка поля, px; выше поля y < 0, ниже — больше 960
    float k = u_deep.y < 0.5 ? 0.0 : smoothstep(934.0, 1006.0, sp.y + 7.0 * sin(sp.x * 0.021 + u_time * 0.5) + 4.0 * sin(sp.x * 0.05 - u_time * 0.8));
    vec3 col = vec3(0.0);
    if (k < 1.0) col = fieldAt(sp, uv);
    if (k > 0.0) col = mix(col, deepAt(sp - u_shake * 0.5, uv), k);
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
  uniform int u_five; // всегда 5: петлю с заранее известной длиной видеокарта Windows разворачивает и собирает потом секундами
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
    for (int i = 0; i < oct; i++) {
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
    // к границе грань сходит на нет — без ступенек. Трещин в целом камне нет: они появляются только от удара (hurt-draw.js), иначе
    // битый кирпич не отличить от нового
    float h = (dot(tilt, rel) + (rnd2.x - 0.5) * 1.2) * smoothstep(0.0, 4.0, c.x) - dot(rel, rel) * 0.003;
    // бугры и зерно
    h += (fb(q, 4.0, 5) - 0.5) * 7.0 + (fb(q, 48.0, 3) - 0.5) * 0.7;
    // между гранями — мягкая ложбинка
    h -= 0.22 * (1.0 - smoothstep(0.0, 5.0, c.x));
    // поры
    float pore = smoothstep(0.78, 0.9, vn(q / P * 40.0 + 5.0, 40.0));
    h -= pore * 0.9;
    // тон: пятна, у грани свой оттенок, мазки вдоль её направления, тёмное дно пор, редкие блёстки
    float ang = rnd2.y * 6.2832;
    vec2 dir = vec2(cos(ang), sin(ang));
    float stroke = vn(vec2(dot(q, dir) * 0.08, dot(q, vec2(-dir.y, dir.x)) * 0.6), 1e4);
    float t = 0.84 + 0.32 * fb(q + 50.0, 3.0, 4) + (rnd.x - 0.5) * 0.12 + (stroke - 0.5) * 0.08;
    t *= 1.0 - 0.35 * pore;
    t += 0.25 * smoothstep(0.94, 0.985, vn(q / P * 90.0 + 2.0, 90.0));
    return vec2(h, t);
  }
  void main() {
    vec2 q = v_uv * P, e = vec2(0.5 * P / ${STONE_N}.0, 0.0);
    vec2 c = vec2(0.0), g = vec2(0.0);
    for (int i = 0; i < u_five; i++) { // сама точка и четыре вокруг
      vec2 d = i == 0 ? vec2(0.0) : i == 1 ? e.xy : i == 2 ? -e.xy : i == 3 ? e.yx : -e.yx, s = stone(q + d);
      if (i == 0) c = s; else g += d * s.x;
    }
    g /= 2.0 * e.x * e.x;
    o = vec4(clamp(0.5 + g * 0.25, 0.0, 1.0), clamp(c.y * 0.5, 0.0, 1.0), clamp(c.x / 14.0 + 0.5, 0.0, 1.0));
  }`;

  const FS_BRIGHT = `#version 300 es
  precision highp float;
  in vec2 v_uv; out vec4 o;
  uniform sampler2D u_tex; uniform vec2 u_texel; uniform float u_thr;
  void main() {
    vec3 c = texture(u_tex, v_uv + u_texel * vec2(-0.5, -0.5)).rgb + texture(u_tex, v_uv + u_texel * vec2(0.5, -0.5)).rgb
           + texture(u_tex, v_uv + u_texel * vec2(-0.5, 0.5)).rgb + texture(u_tex, v_uv + u_texel * vec2(0.5, 0.5)).rgb;
    c = clamp(c * 0.25, 0.0, 60.0); // «не число» в одной точке размытие разнесло бы на весь экран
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
  uniform float u_vh; // высота холста в px поля
  uniform int u_nw; uniform vec4 u_w[${MAX_WARP}]; // ударные волны: x, y (px поля), радиус и насколько сдвигает (px)
  uniform vec4 u_ra; uniform vec3 u_rb; // воронка тарелки (ufo.js): x, y, радиус, закрутка; втягивание, рябь (px) и её ход
  // Шум −1…1, соседние точки всегда далеки друг от друга (interleaved gradient noise, Jimenez), края реже середины
  float grain(vec2 p) {
    float n = fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) * 2.0 - 1.0;
    return sign(n) * (1.0 - sqrt(1.0 - abs(n)));
  }
  void main() {
    vec2 d = v_uv - 0.5, w = vec2(0.0);
    float ab = 0.0012 + u_ab * 0.006;
    // сжатый воздух преломляет всё, что за ним: снаружи гребня картина сдвинута к центру, внутри — от него
    for (int i = 0; i < u_nw; i++) {
      vec2 q = v_uv * vec2(${W}.0, u_vh) - u_w[i].xy;
      float r = length(q), x = (r - u_w[i].z) / (20.0 + 0.18 * u_w[i].z), k = max(0.0, 1.0 - x * x);
      w += q / max(r, 1.0) * 2.0 * x * k * k * u_w[i].w;
    }
    w /= vec2(${W}.0, u_vh);
    vec2 z = vec2(0.0);
    if (u_ra.z > 0.0) {
      vec2 q = v_uv * vec2(${W}.0, u_vh) - u_ra.xy;
      float r = length(q), n = min(r / u_ra.z, 1.0), k = (1.0 - n * n) * (1.0 - n * n), a = u_ra.w * k;
      z = mat2(cos(a), sin(a), -sin(a), cos(a)) * q * (1.0 + u_rb.x * k) - q + q / max(r, 1.0) * u_rb.y * (1.0 - n * n) * sin(r * 0.14 - u_rb.z);
      z /= vec2(${W}.0, u_vh);
    }
    vec3 c;
    c.r = texture(u_scene, v_uv + d * ab + w * 0.8 + z * 0.95).r;
    c.g = texture(u_scene, v_uv + w + z).g;
    c.b = texture(u_scene, v_uv - d * ab + w * 1.25 + z * 1.06).b;
    vec3 bl = texture(u_b1, v_uv + z).rgb * 0.85 + texture(u_b2, v_uv + z).rgb * 1.15;
    c += bl;
    c += u_flashCol * u_flash;
    float vig = smoothstep(1.05, 0.3, length(d * vec2(1.1, 0.95)));
    c *= mix(0.6, 1.0, vig);
    c *= 0.97;
    c = c / (1.0 + max(c - 0.9, 0.0) * 0.6); // мягкое ограничение пересветов
    // У экрана 256 ступеней яркости, и в темноте плавный свет ложился бы полосами. Крупинка в одну ступень, своя у каждой
    // точки и каждого цвета, прячет границы между ними: на глаз переход сплошной.
    vec3 g = vec3(grain(gl_FragCoord.xy), grain(gl_FragCoord.xy + vec2(47.0, 17.0)), grain(gl_FragCoord.xy + vec2(13.0, 71.0)));
    o = vec4(c + g / 255.0, 1.0);
  }`;

  let gl, canvas;
  const DROP = [0x8CE0]; // COLOR_ATTACHMENT0
  let pMain, pBg, pBright, pBlur, pComp;
  let sceneBufs, lightBufs, bufs, fullVao; // bufs — тот круг буферов, из которого рисуется сейчас
  let T = null; // render targets
  let hdr = false;
  // Вершина — 13 чисел: место (2), цвет (4), узор (3), свет (R.lit, четыре байта в одном числе), края кирпича (3)
  const FL = 13, MAXV = 3 * 40000;
  const data = new Float32Array(MAXV * FL), bits = new Uint32Array(data.buffer), idx = new Uint32Array(MAXV * 4);
  let nv = 0, ni = 0; // вершин и номеров вершин (по три на треугольник) накоплено к отрисовке
  let cr = 1, cg = 1, cb = 1, ca = 1;
  let dr = 1, dg = 1, db = 1, da = 1;
  const DARK = 128 << 8 | 128 << 16;
  let cl = DARK; // освещение текущих примитивов (см. R.lit)
  let uView, pStone;

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  }
  // Буферы вершин по кругу. Один общий, пока видеокарта ещё рисует из него прошлый кадр, переписать нельзя: браузер
  // либо ждёт её, либо копирует буфер целиком, — а на телефоне это несколько мегабайт каждый кадр.
  function ring(n) {
    const list = [], st = FL * 4;
    for (let i = 0; i < n; i++) {
      const b = { vao: gl.createVertexArray(), vbo: gl.createBuffer(), size: 0 };
      gl.bindVertexArray(b.vao); gl.bindBuffer(gl.ARRAY_BUFFER, b.vbo);
      for (const [k, size, at, type] of [[0, 2, 0, gl.FLOAT], [1, 4, 8, gl.FLOAT], [2, 3, 24, gl.FLOAT], [3, 4, 36, gl.UNSIGNED_BYTE], [4, 3, 40, gl.FLOAT]]) {
        gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, size, type, false, st, at);
      }
      b.ibo = gl.createBuffer(); b.isize = 0;
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.ibo);
      list.push(b);
    }
    return { list, i: 0 };
  }
  // Программы сначала все отдаём драйверу и ни о чём не спрашиваем: тогда он собирает их разом на своих потоках.
  // Спросить, что вышло, — значит ждать, пока он закончит, поэтому это делает R.settle или первое обращение к u.
  let making = [], parallel = null; // программы, про которые ещё не спрашивали
  function program(vs, fs, own) { // own — для одного уровня (geode-gl.js, disco-gl.js): драйвер получит её, когда попросят, см. assemble
    const p = gl.createProgram();
    let sh = null, u = null;
    const pr = {
      p,
      start() {
        if (sh) return;
        sh = [compile(gl.VERTEX_SHADER, vs), compile(gl.FRAGMENT_SHADER, fs)];
        for (const s of sh) gl.attachShader(p, s);
        gl.linkProgram(p);
      },
      get u() { if (!u) { pr.start(); u = made(p, sh); } return u; },
    };
    if (!own) { pr.start(); making.push(pr); }
    return pr;
  }
  const busy = pr => !!parallel && gl.getProgramParameter(pr.p, parallel.COMPLETION_STATUS_KHR) === false;
  // Программы больших уровней собираются между кадрами, не больше двух сразу: начатую сборку не отменить, и если страницу в это время
  // обновить или закрыть, Chrome стоит, пока драйвер не закончит всё, что ему отдали. now — этот список нужнее остальных.
  // Ответ — обещание; его share — сколько уже собрано, 0…1
  const jobs = new WeakMap();
  let queue = [], pumping = false;
  function assemble(list, now) {
    let job = jobs.get(list);
    if (!job) {
      job = { wait: list.slice(), left: list.length };
      job.done = new Promise((ok, no) => { job.ok = ok; job.no = no; });
      job.done.catch(() => {});                  // ждать её может быть уже некому
      Object.defineProperty(job.done, 'share', { get: () => 1 - job.left / list.length });
      jobs.set(list, job); queue.push(job);
      if (!pumping) pump();
    }
    if (now && queue.includes(job)) queue = [job, ...queue.filter(q => q !== job)];
    return job.done;
  }
  async function pump() {
    const drop = (job, e) => { queue = queue.filter(q => q !== job); if (e) job.no(e); else job.ok(); };
    let going = [];
    pumping = true;
    while (queue.length) {
      if (gl.isContextLost()) { for (const job of queue) drop(job, new Error('context')); break; }
      going = going.filter(([pr, job]) => {
        if (busy(pr)) return true;
        try { pr.u; if (!--job.left) drop(job); } catch (e) { drop(job, e); }
        return false;
      });
      for (let job; going.length < 2 && (job = queue.find(q => q.wait.length));) { const pr = job.wait.shift(); pr.start(); going.push([pr, job]); }
      await new Promise(r => { setTimeout(r, 15); });
    }
    pumping = false;
  }
  function made(p, sh) {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Shader: ' + (sh.map(s => gl.getShaderInfoLog(s) || '').join('') || gl.getProgramInfoLog(p)));
    for (const s of sh) gl.deleteShader(s);
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i).name;
      u[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, name); // массив: «u_src[0]» → u.u_src
    }
    return u;
  }
  // Готовы ли все программы. wait = false — не ждать драйвер, если он ещё занят (умеет ли браузер об этом сказать,
  // зависит от него; не умеет — ждём). Не собралась главная — ошибка, а без света и кадров взрыва играть можно.
  R.settle = (wait = true) => {
    if (!making.length) return true;
    if (gl.isContextLost()) return false; // вернётся — build начнёт заново
    if (!wait && making.some(busy)) return false;
    making = [];
    for (const pr of [pMain, pBg, pBright, pBlur, pComp, pStone]) pr.u;
    uView = pMain.u.u_view;
    bakeStone();
    if (R.giAvailable) {
      try { AK.GI.check(); } catch (e) { console.warn('No global illumination:', e); AK.GI.ready = R.giAvailable = false; }
    }
    try { if (blast) blast.check(); } catch (e) { console.warn('No explosion frames:', e); blast = null; R.blastReady = false; }
    return true;
  };

  function target(w, h, plain = false) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (hdr && !plain) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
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
    // Название видеокарты — чтобы запомненное автокачество относилось к ней (main.js), и класс: встроенная
    // (и мобильная) видеокарта тянет заметно меньше, авто начинает с ней с лёгкого качества
    try {
      const di = gl.getExtension('WEBGL_debug_renderer_info');
      R.gpuName = String(gl.getParameter(di ? di.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
    } catch (e) { R.gpuName = ''; }
    // Некоторые браузеры выдают программный контекст даже при
    // failIfMajorPerformanceCaveat. Не запускаем на нём авто с тяжёлого света.
    if (/SwiftShader|llvmpipe|softpipe|Microsoft Basic Render Driver/i.test(R.gpuName)) R.software = true;
    // Телефон узнаём по пальцу вместо мыши: iPhone называет себя просто «Apple GPU», как и мощный Mac.
    R.weakGpu = matchMedia('(pointer: coarse)').matches
      || (/Intel|Mali|Adreno|PowerVR|Radeon\(TM\) Graphics|Radeon Graphics|Vega \d+ Graphics/i.test(R.gpuName)
        && !/\bArc\b/i.test(R.gpuName));
    // Браузер может отнять контекст: на телефоне — у свёрнутой вкладки, на компьютере — при сбое драйвера. Без
    // preventDefault он его уже не вернёт. Пока контекста нет, R.ok = false и рисовать нельзя; вернул — всё,
    // что лежало у видеокарты, пропало, и build создаёт это заново.
    canvas.addEventListener('webglcontextlost', e => {
      e.preventDefault();
      R.ok = false;
      if (AK.GI) AK.GI.ready = false;
      if (R.onLost) R.onLost();
    });
    canvas.addEventListener('webglcontextrestored', () => { build(); if (R.onRestore) R.onRestore(); });
    build();
    return true;
  };
  R.ok = false;
  R.onLost = R.onRestore = null; // main.js: контекст пропал и вернулся (буферы ждут R.resize)

  // Всё, что лежит у видеокарты: расширения, программы, буферы, текстуры. Размерные цели создаст R.resize.
  function build() {
    T = msaa = targetAA = giTex = wTex = gpuOpen = null;
    making = [];
    parallel = gl.getExtension('KHR_parallel_shader_compile');
    wTw = wTh = nv = ni = gpuQ.length = gpuFree.length = 0;
    hdr = !!gl.getExtension('EXT_color_buffer_float');
    tq = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    R.gpu = tq ? { frame: 0, gi: 0, prep: 0, back: 0, main: 0, post: 0 } : null;
    pMain = program(VS_MAIN, FS_MAIN);
    pBg = program(VS_FULL, FS_BG);
    pBright = program(VS_FULL, FS_BRIGHT);
    pBlur = program(VS_FULL, FS_BLUR);
    pComp = program(VS_FULL, FS_COMP);
    pStone = program(VS_FULL, FS_STONE);

    sceneBufs = ring(6); lightBufs = ring(4);

    fullVao = gl.createVertexArray();
    gl.bindVertexArray(fullVao);
    const fb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, fb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindVertexArray(null);
    // глобальное освещение — только при float-целях рендера
    if (hdr && AK.GI) {
      try { AK.GI.init(gl, program, full, VS_FULL, R.software ? 'low' : 'high'); } catch (e) { console.warn('No global illumination:', e); }
    }
    R.giAvailable = !!(AK.GI && AK.GI.ready);
    initSky();
    initReef();
    initBlast();
    hose = AK.PumpGL.painter(gl, program);
    wet = AK.SplashGL.painter(gl, program, hdr);
    initSpots();
    initGeode();
    initDisco();
    initFlesh();
    initShades();
    R.ok = true;
  }

  // Одна и та же панорама в меню и WebGL. До загрузки или при открытии
  // с file:// оставляем однотонное небо со звёздами.
  let skyTex, skyW = 1; // skyW — ширина загруженной картины
  // Живая панорама (sky.js) рисуется в свою текстуру за несколько кадров; в ней только то, что видно за полем,
  // с запасом на преломление воды. R.skyEvery — за сколько, 0 — за полем неподвижная картина.
  const SKY_RECT = [0.235, 0, 0.53, 1], WHOLE = [0, 0, 1, 1];
  let liveSky = null, livePaint = null, liveOff = false;
  // Новый кадр панорамы рисуется в запасную текстуру полосами, по одной за кадр игры: skyN — какая по счёту, skyT —
  // время этого кадра панорамы, skyPer — на сколько полос он разбит. Закончен — текстуры меняются местами.
  let nextSky = null, skyN = 0, skyT = 0, skyPer = 0;
  R.skyEvery = 2;
  function dropSky() { freeTarget(liveSky); freeTarget(nextSky); liveSky = nextSky = null; }
  function paintSky() {
    if (liveOff || !AK.Sky || !AK.Sky.ready || AK.Sky.calm()) return;
    // Точек столько, сколько покажет поле (на слабой видеокарте чуть меньше: за полем картина приглушена)
    const w = Math.min(R.weakGpu ? 760 : 1300, Math.round(canvas.width * SKY_RECT[2] / 0.5)), h = Math.round(w * 887 / (1774 * SKY_RECT[2]));
    if (liveSky && liveSky.w !== w) dropSky();
    const n = R.skyEvery;
    if (!n) return;
    try {
      if (!livePaint) livePaint = AK.Sky.painter(gl);
      if (!liveSky) {
        liveSky = target(w, h, true);
        livePaint.draw(liveSky.fb, w, h, SKY_RECT);
        return;
      }
      if (!nextSky) { nextSky = target(w, h, true); skyPer = 0; }
      if (skyPer !== n) { skyPer = n; skyN = 0; }
      if (!skyN) skyT = AK.Sky.time();
      const y = Math.round(h * skyN / n);
      livePaint.draw(nextSky.fb, w, h, SKY_RECT, { t: skyT, parts: n > 1 ? [[0, y, w, Math.round(h * (skyN + 1) / n) - y]] : null });
      skyN = (skyN + 1) % n;
      if (!skyN) [liveSky, nextSky] = [nextSky, liveSky];
    } catch (e) { console.warn(e.message); liveOff = true; dropSky(); }
  }
  // Программу и текстуры живой панорамы лучше создать заранее, в меню: в игре это сорвало бы первые кадры
  R.warmSky = () => { if (R.ok) paintSky(); };
  function initSky() {
    liveSky = nextSky = null; liveOff = false; // прежние пропали вместе с контекстом
    livePaint = !AK.Sky || R.software || location.protocol === 'file:' || AK.Sky.calm() ? null : AK.Sky.painter(gl); // программа — вместе с остальными
    skyTex = gl.createTexture();
    bindTex(6, skyTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([5,20,48,255]));
    const img = document.getElementById('sky');
    if (!img || location.protocol === 'file:') return;
    function upload() {
      bindTex(6, skyTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      skyW = img.naturalWidth;
    }
    if (img.naturalWidth) upload();
    else img.addEventListener('load', upload, { once: true });
  }

  // Морское дно под полем: картина и маска. Нужны только на стоящем телефоне — тогда и загружаются; пока их нет
  // (или страница открыта с диска), в глубине просто тёмная вода.
  const REEF = ['art/reef.webp', 'art/reef-mask.webp'], reef = { img: null, tex: [], n: 0, at: 0 }; // at — когда обе загрузились
  function initReef() {
    reef.n = reef.at = 0;
    reef.tex = REEF.map((_, i) => {
      const x = gl.createTexture();
      bindTex(6, x);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(i ? [0, 0, 0, 255] : [3, 22, 38, 255]));
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return x;
    });
    if (reef.img) loadReef();
  }
  function loadReef() {
    if (location.protocol === 'file:' || reef.n || !R.ok && !reef.tex.length) return;
    if (!reef.img) reef.img = REEF.map(src => { const i = new Image(); i.src = src; return i; });
    reef.n = 1;
    const tex = reef.tex; // пока файл читался, контекст мог пропасть и вернуться
    reef.img.forEach((img, i) => {
      const upload = () => {
        if (tex !== reef.tex || gl.isContextLost()) return;
        bindTex(6, tex[i]);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        if (i) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
        if (++reef.n > REEF.length) reef.at = performance.now();
      };
      if (img.complete && img.naturalWidth) upload(); else img.addEventListener('load', upload, { once: true });
    });
  }
  R.reefReady = () => !!reef.img && reef.img.every(i => i.complete && i.naturalWidth > 0);

  // Прожекторы (lamps-draw.js): у каждого вида своя картинка, а на уровне вид один, поэтому у видеокарты всегда только она. Файл читается
  // в стороне от игры. R.spotReady — картинка уже там
  let lampTex = null, lampArt = '';
  const lampFile = {};
  R.spotReady = false;
  function initSpots() {
    lampTex = gl.createTexture(); lampArt = ''; R.spotReady = false;
    bindTex(13, lampTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_MAX_LOD, 2],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameterf(gl.TEXTURE_2D, k, v);
  }
  R.spotArt = async (src, later = false) => { // later — пока только скачать
    if (src === lampArt || later && lampFile[src] || !R.ok || location.protocol === 'file:') return;
    if (!later) { lampArt = src; R.spotReady = false; }
    const tex = lampTex; // пока файл читался, могли смениться уровень и контекст
    try {
      lampFile[src] = lampFile[src] || fetch(src).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); });
      if (later) return void await lampFile[src];
      const img = await createImageBitmap(await lampFile[src], { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' });
      if (tex === lampTex && src === lampArt && !gl.isContextLost()) {
        bindTex(13, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.generateMipmap(gl.TEXTURE_2D);
        R.spotReady = true;
      }
      img.close();
    } catch (e) {
      delete lampFile[src]; console.warn('No spotlight picture:', e.message);
      setTimeout(() => { if (src === lampArt && !R.spotReady) lampArt = ''; }, 8000); // связь моргнула — попробуем ещё раз
    }
  };

  // Кадры взрывов (blast.js). R.blastReady — картинка у видеокарты; до этого взрывы рисуются пятнами.
  let blast = null;
  R.blastReady = false;
  function initBlast() {
    R.blastReady = false; blast = null;
    blast = AK.Blast.painter(gl, program, full, VS_FULL);
    const mine = blast; // пока файл читался, контекст мог пропасть и вернуться
    AK.Blast.load(img => { if (blast === mine && !gl.isContextLost()) { mine.take(img); R.blastReady = mine.ready; } });
  }
  R.flip = (...a) => blast.quad(...a);
  // Рисует накопленное R.flip поверх уже нарисованного и возвращается к обычным примитивам
  R.flips = () => {
    flush();
    if (R.warming) blast.quad(-9e3, -9e3, 1, 0, 1, 0, null, 0, 0, 1, 1); // взрыва нет — рисуем его за краем
    blast.draw(view, R.gi ? 1 : 0, R.amb);
    gl.useProgram(pMain.p);
  };

  // Водомёт (pump-gl.js): R.jet(a, b, c, d) складывает четырёхугольник воды, R.jets рисует накопленное
  let hose = null;
  R.jet = (a, b, c, d) => hose.quad(a, b, c, d);
  R.jets = t => {
    if (R.warming) { const v = [-9e3, -9e3, 0, 0, 0, 0, 0, 0, 1, 1]; hose.quad(v, v, v, v); }
    if (!hose.n) return;
    flush();
    hose.draw(view, [(V1 - V0) / H, 1 - V1 / H], R.gi ? 1 : 0, R.amb, t);
    gl.useProgram(pMain.p);
  };

  // Удар воды (splash-gl.js): до R.begin частицы складываются в карту, среди обычных примитивов по ней рисуется вода
  let wet = null;
  R.splashPrepare = () => { wet.prepare(R.warming); };
  R.splash = t => {
    if (!wet.on) return;
    flush();
    wet.draw(view, [(V1 - V0) / H, 1 - V1 / H], R.gi ? 1 : 0, R.amb, t);
    gl.useProgram(pMain.p);
  };

  // Большие уровни — глыба с коньком (geode-gl.js) и бальный зал (disco-gl.js) — со своими картинками и программами. Приезжают, когда
  // уровень близко: art(true) — пока его выбирают: скачать картинки и собрать программы; art() — всё, и к видеокарте.
  // R.geodeReady, R.discoReady — всё на месте. Не вышло — уровень нарисован просто, а через RETRY мс попробуем ещё раз
  const RETRY = 5000, bigs = {};
  function big(name, make) {
    const flag = name + 'Ready', b = bigs[name] = { painter: null, asked: false, going: false, failed: 0 };
    R[flag] = false;
    b.art = (later = false) => {
      if (R[flag] || b.going || !R.ok || location.protocol === 'file:' || (b.failed && performance.now() - b.failed < RETRY)) return;
      const mine = b.painter = b.painter || make();
      if (later) { mine.fetch().catch(() => {}); if (!R.software && !matchMedia('(pointer: coarse)').matches) mine.build(); return; } // на телефоне список бы дёргался
      b.asked = b.going = true;
      mine.load().then(() => { if (b.painter === mine) { R[flag] = true; b.going = false; b.failed = 0; } }).catch(e => {
        if (b.painter !== mine || gl.isContextLost()) return;
        console.warn(`No pictures for ${name}:`, e.message);
        b.going = false; b.failed = performance.now(); // программы целы: в другой раз — только картинки
      });
    };
    b.init = () => { b.painter = null; R[flag] = b.going = false; b.failed = 0; if (b.asked) b.art(); };
    return b;
  }
  // Сколько уже готово, 0…1, если уровень ждёт своих картинок; null — ждать нечего: всё на месте или не вышло
  R.coming = name => {
    const b = bigs[name];
    b.art();
    return b.going && !b.failed ? b.painter.share() : null;
  };

  const geode = big('geode', () => AK.GeodeGL.painter(gl, program, assemble, full, VS_FULL, hdr));
  const initGeode = geode.init;
  R.geodeArt = geode.art;
  R.geodeState = () => geode.painter.state;
  R.geodeData = () => geode.painter.data;
  // До R.begin: какие куски где, маска и лучи
  R.geodePrepare = (dirty, src, t) => { geode.painter.prepare(dirty, src, t); };
  // Дальше — среди обычных примитивов: накопленное уходит на экран раньше
  R.geodeFrame = art => {
    flush();
    geode.painter.frame({ view, w: canvas.width, h: canvas.height, vy: [(V1 - V0) / H, 1 - V1 / H], gi: R.gi ? 1 : 0, top: { n: top.n, p: top.ps, d: top.d, c: top.c } }, art);
    gl.useProgram(pMain.p);
  };
  R.geodeDraw = (mode, n) => { flush(); geode.painter.draw(mode, n); gl.useProgram(pMain.p); };

  // R.hall — свет зала в этом кадре (disco-draw.js)
  R.hall = null;
  const disco = big('disco', () => { const Q = AK.DiscoGL; return Q.painter(gl, program, assemble, full, VS_FULL, hdr, FS_BG.replace('precision highp float;', 'precision highp float;\n#define HALL\n' + Q.LIB + Q.HALL)); });
  const initDisco = () => { R.hall = null; disco.init(); };
  R.discoArt = disco.art;
  R.discoState = () => disco.painter.state;
  R.discoData = () => disco.painter.data;
  R.discoPrepare = e => { disco.painter.prepare(e, canvas.width, canvas.height); }; // до R.begin: пятна на стенах
  R.discoDraw = (mode, e, n) => { flush(); disco.painter.draw(mode, view, canvas.width, e, n); gl.useProgram(pMain.p); };

  // Гость зала: false — его картинка ещё не приехала
  R.discoInvite = kind => { if (disco.painter) disco.painter.invite(kind); };
  R.discoLoose = (e, k) => { flush(); disco.painter.loose(view, e, k); gl.useProgram(pMain.p); };
  R.discoRay = (...a) => { if (!R.discoReady) return; flush(); disco.painter.ray(view, ...a); gl.useProgram(pMain.p); };
  R.discoKey = (e, x, y, s, m, k) => { if (!R.discoReady) return false; flush(); disco.painter.key(view, canvas.width, e, x, y, s, m, k); gl.useProgram(pMain.p); return true; };
  R.discoGuest = (kind, e, o) => { if (!R.discoReady || !disco.painter.here(kind)) return false; flush(); disco.painter.guest(kind, view, e, o); gl.useProgram(pMain.p); return true; };

  // Живой корабль: R.meat(true) — дальше рисует программа плоти (обычные примитивы она тоже умеет), R.meat(false) — обратно
  const flesh = big('flesh', () => AK.FleshGL.painter(gl, program, assemble, full, VS_FULL, VS_MAIN, FS_MAIN.replace('precision highp float;', 'precision highp float;\n  #define MEAT'))), initFlesh = flesh.init;
  let meaty = false, setFrame = null;
  R.fleshArt = flesh.art;
  R.meat = on => {
    if (on === meaty || !R.fleshReady || !setFrame) return;
    flush(); meaty = on;
    if (!on) { gl.useProgram(pMain.p); return; }
    const pr = flesh.painter.meat; gl.useProgram(pr.p);
    if (pr.frame !== setFrame) { pr.frame = setFrame; gl.uniform4fv(pr.u.u_view, view); gl.uniform1i(pr.u.u_sha, 14); gl.uniform1f(pr.u.u_time, setFrame.time); setFrame(pr.u); waterUniforms(pr.u); }
    flesh.painter.hang(pr.u); gl.uniform1f(pr.u.u_sunk, sunk);
  };
  let sunk = 0; // 1 — то, что рисуется плотью, под водой гаснет вместе с корпусом
  R.sunk = v => { if (v === sunk) return; if (meaty) flush(); sunk = v; if (meaty) gl.uniform1f(flesh.painter.meat.u.u_sunk, v); };
  R.view = () => Array.from(view); // для тестов: где на холсте точка поля
  R.bodyWalls = () => !!flesh.painter?.walled(); // приехали ли стены желудка, кладки и лёгких
  // Рана органа: четыре угла поля v (x, y на экране), lx0…ly1 — они же в координатах органа, slot — место на листе (gore.js)
  R.gorePaint = (name, x, y, w, h, px) => { if (R.fleshReady) { flush(); flesh.painter.paint(name, x, y, w, h, px); } };
  R.gore = (slot, v, lx0, ly0, lx1, ly1, sx, sy, beat, a, dry = 0) => { // dry — насколько подсохла вся разом
    ensure(4); ce0 = sx; ce1 = sy; ce2 = dry; const c = nv, G = AK.Gore.T, u0 = (slot % 4) * G, v0 = (slot >> 2) * G;
    for (let i = 0; i < 4; i++) { const x = i === 1 || i === 2, y = i > 1; vert(v[i * 2], v[i * 2 + 1], (u0 + (x ? G - 0.5 : 0.5)) / (G * 4), (v0 + (y ? G - 0.5 : 0.5)) / (G * AK.Gore.ROWS), beat, a, x ? lx1 : lx0, y ? ly1 : ly0, 1014); }
    for (const i of [0, 1, 2, 0, 2, 3]) idx[ni++] = c + i; ce0 = ce1 = ce2 = 0;
  };
  R.meatHull = e => { if (!R.fleshReady || !setFrame) return; flesh.painter.walls(); flush(); e.time = setFrame.time; flesh.painter.hull(e, view, frameShake, u => { setFrame(u); waterUniforms(u); }); gl.useProgram(pMain.p); };

  R.resize = function (pw, ph) {
    if (!R.ok) return;
    // Частота и детализация света могут измениться без изменения буферов сцены.
    if (T && T.scene.w === pw && T.scene.h === ph && targetAA === R.aa) return;
    targetAA = R.aa;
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
  let msaa = null, targetAA = null;
  R.aa = true; R.software = false; R.weakGpu = false; R.gpuName = '';
  R.pace = 0; R.skipped = false; // main.js: сколько мс от кадра до кадра (0 — в каждом обновлении экрана) и пропущено ли это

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
    const pr = pStone, t = { tex: gl.createTexture() };
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, STONE_N, STONE_N, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    t.fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    gl.viewport(0, 0, STONE_N, STONE_N);
    gl.disable(gl.BLEND);
    gl.useProgram(pr.p); gl.uniform1i(pr.u.u_five, 5);
    full();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(t.fb);
    gl.deleteProgram(pr.p);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    stoneParams();
    stoneTex = t.tex;
    gl.useProgram(pMain.p);
    gl.uniform1i(pMain.u.u_stone, 5); gl.uniform1i(pMain.u.u_spot, 13); gl.uniform1i(pMain.u.u_sha, 14);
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
  // Цель следующего прохода; он закрасит её целиком. Видеокарта телефона рисует плитками в своей быстрой памяти и без
  // очистки сначала загрузила бы туда прежнее содержимое — у сцены со сглаживанием это 35 МБ каждый кадр.
  function to(t) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null);
    gl.viewport(0, 0, t ? t.w : canvas.width, t ? t.h : canvas.height);
    if (t && !R.software) gl.clear(gl.COLOR_BUFFER_BIT);
  }

  // ---- Глобальное освещение ----
  // R.gi — есть ли свет в этом кадре; R.giOn — выбор игрока; R.amb — рассеянный свет, который есть везде.
  // R.giEvery — раз во сколько кадров свет считается заново: 2 — через кадр, в остальных кадрах рисунок берёт
  // прошлый. Свет меняется плавно, на глаз разница почти не видна, а работы у видеокарты от него вдвое меньше. Сам
  // расчёт при этом разложен на два кадра поровну (GI.begin, GI.finish): кадры одинаковые, без рывков через один.
  R.gi = false; R.giOn = true; R.giAvailable = false; R.giDebug = -1; R.amb = [0.1, 0.105, 0.13]; R.giEvery = 1;
  R.dark = 0; // насколько темно на поле, 0…1 (lamps.js)
  R.solo = 0; // насколько погашен общий свет, 0…1: светят одни прожекторы
  R.giLag = 0; // на сколько кадров свет, который сейчас считается, в среднем отстанет от рисунка (см. draw.js)
  let giTex = null, giPhase = 0; // giTex — карта света, посчитанная в прошлый раз (сменилось качество — её нет)
  R.toggleGI = () => { R.giOn = !R.giOn; return R.giOn && R.giAvailable; };

  // ---- Время видеокарты ----
  // Сколько видеокарта на самом деле рисует кадр (EXT_disjoint_timer_query_webgl2, если браузер его даёт):
  // отдельно свет (сцена освещения и каскады) и всё остальное. Ответ приходит через кадр-другой, поэтому
  // R.gpu — последний известный кадр, мс: frame — весь, gi — из него свет; null — замерять нечем. Самописец просит ещё и по
  // частям (R.gpuParts): prep — то, что готовится до кадра (зал и механизм шара, глыба, брызги), back — небо и пол, main —
  // всё, что на поле, post — свечение и сборка.
  R.gpuParts = false;
  const parts = {}; // сколько уже насчитано в кадре n
  let tq = null, gpuOpen = null, gpuN = 0, giN = -1, giMs = 0;
  const gpuQ = [], gpuFree = [];
  function gpuStart(tag) {
    if (!tq || gpuOpen) return;
    const q = gpuFree.pop() || gl.createQuery();
    gl.beginQuery(tq.TIME_ELAPSED_EXT, q);
    gpuOpen = { q, tag, n: gpuN };
  }
  function gpuStop(end = false) {
    if (!gpuOpen) return;
    gpuOpen.end = end; // последний замер кадра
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
      if (x.tag === 'gi') { giN = x.n; giMs = ms; continue; }
      if (parts.n !== x.n) Object.assign(parts, { n: x.n, prep: 0, back: 0, main: 0, post: 0 });
      parts[x.tag] = ms;
      if (!x.end) continue;
      const g = R.gpu;
      g.gi = giN === x.n ? giMs : 0; g.prep = parts.prep; g.back = parts.back; g.main = parts.main; g.post = parts.post;
      g.frame = g.gi + g.prep + g.back + g.main + g.post;
    }
  }

  // Какие y поля показывает холст: v0 — верхний край, v1 — нижний. Обычно это само поле; на стоящем телефоне холст
  // занимает весь экран (main.js): выше поля — небо под счётом, ниже — глубина с морским дном (deep.js).
  let V0 = 0, V1 = H;
  R.field = (v0 = 0, v1 = H) => {
    V0 = v0; V1 = v1;
    if (R.deep = v1 > H + 8) loadReef();
  };
  R.deep = false;
  Object.defineProperties(R, { top: { get: () => V0 }, bottom: { get: () => V1 } });
  const fieldY = u => gl.uniform2f(u, (V1 - V0) / H, 1 - V1 / H);

  const view = new Float32Array(4);
  // whole — весь вид холста, иначе только поле (сцена освещения)
  function batchTo(fb, w, h, shx, shy, whole = false) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.viewport(0, 0, w, h);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(pMain.p);
    const top = whole ? V0 : 0, k = 2 / (whole ? V1 - V0 : H);
    view.set([2 / W, -k, -1 + (2 * shx) / W, 1 + k * (top - shy)]);
    gl.uniform4fv(uView, view);
    bufs = whole ? sceneBufs : lightBufs;
    nv = ni = 0; cl = DARK;
  }

  // Сцена освещения: rgb — излучение, альфа — заслонка. Рисуется теми же примитивами в низком разрешении.
  let giShx = 0, giShy = 0, giSplit = false;
  // Прогрев: игра рисует настоящий кадр, пока её холст скрыт под меню (main.js). Драйвер телефона доделывает программу
  // и выделяет память под текстуры только при первом рисовании — пусть это случится здесь, а не на первых ударах.
  R.warming = false;
  R.gloss = false; // блеск кирпичей в этом кадре (draw.js)
  R.warm = frame => {
    R.warming = true;
    try { frame(); } finally { R.warming = false; }
  };

  R.beginGI = function (shx, shy, every = R.giEvery) {
    R.settle();
    R.gi = R.giOn && R.giAvailable;
    if (!R.gi) { giTex = null; return false; }
    const kept = giTex === AK.GI.light; // свет уже есть — можно показывать его, пока считается новый
    giPhase = (giPhase + 1) % Math.max(1, every);
    if (giPhase && kept) { // этот кадр — со светом прошлого; в первом из них доделываем начатый
      if (AK.GI.pending) { gpuStart('gi'); gl.disable(gl.BLEND); bindTex(3, null); AK.GI.finish(); gpuStop(); }
      return false;
    }
    giTex = AK.GI.light; giPhase = 0;
    giSplit = every > 1 && kept;
    R.giLag = giSplit ? 1.5 : 0;
    gpuStart('gi');
    const t = AK.GI.scene, t0 = AK.GI.light;
    batchTo(t.fb, t.w, t.h, shx, shy);
    giShx = shx; giShy = shy; AK.GI.ns = 0;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(pMain.u.u_gi, R.gloss && kept ? 1 : 0);
    gl.uniform1f(pMain.u.u_gloss, 0);
    if (R.gloss && kept) { // кирпичи светят и отражённым: чем их осветило в прошлый раз (draw.js giScene)
      bindTex(3, t0.tex); gl.uniform1i(pMain.u.u_light, 3); gl.uniform1i(pMain.u.u_ns, 0);
      gl.uniform2f(pMain.u.u_res, t.w, t.h); gl.uniform2f(pMain.u.u_vy, 1, 0);
    }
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
    if (half >= Math.PI) return R.giLight(x, y, r, er, eg, eb, false);
    const t = AK.GI.scene;
    return AK.GI.addLight((x + giShx) * t.w / W, (H - y - giShy) * t.h / H, r * t.w / W, er, eg, eb, false,
      Math.cos(ang), -Math.sin(ang), Math.cos(half), Math.cos(half * (1 - soft)));
  };
  R.endGI = function (sky) {
    flush();
    gl.disable(gl.BLEND);
    bindTex(3, null);
    if (giSplit) AK.GI.begin(sky); else AK.GI.compute(sky);
    gpuStop();
  };

  // Корпуса кораблей в этом кадре (задаются до R.begin): null — их нет, иначе { scroll, a: [верх, низ],
  // b: [верх, низ] разбитого или null, bridge — высота рубки, n — номер корабля, alarm — тревога 0…1 }
  let shipU = null;
  R.ships = s => { shipU = s; };
  let frameShake = [0, 0];
  R.prep = () => gpuStart('prep'); // отсюда и до R.begin рисуется то, из чего потом складывается кадр
  R.begin = function (time, shx, shy, c1, c2) {
    gpuStop();
    gpuPoll();
    gpuStart(R.gpuParts ? 'back' : 'main');
    frameShake = [shx, shy];
    if (!R.hall) paintSky();
    to(msaa || T.scene);
    gl.disable(gl.BLEND);
    const gi = R.gi ? 1 : 0;
    if (gi) bindTex(3, AK.GI.light.tex);
    const bg = R.hall ? disco.painter.bg : pBg, u = bg.u;
    gl.useProgram(bg.p);
    gl.uniform1f(u.u_time, time);
    gl.uniform3fv(u.u_c1, c1);
    gl.uniform3fv(u.u_c2, c2);
    gl.uniform2f(u.u_shake, shx, shy);
    gl.uniform1f(u.u_gi, gi);
    gl.uniform1i(u.u_light, 3);
    gl.uniform2f(u.u_res, canvas.width, canvas.height);
    fieldY(u.u_vy);
    gl.uniform3f(u.u_deep, V1, R.deep ? 1 : 0, reef.at ? Math.min(1, (performance.now() - reef.at) / 900) : 0);
    gl.uniform1i(u.u_reef, 7); gl.uniform1i(u.u_reefm, 12);
    bindTex(7, reef.tex[0]); bindTex(12, reef.tex[1]);
    gl.uniform3fv(u.u_amb, R.amb);
    gl.uniform1f(u.u_dark, R.dark); gl.uniform1f(u.u_solo, R.solo);
    const sh = shipU, own = sh && sh.live && R.fleshReady ? 1 : 0; // живой корпус рисует R.meatHull: под ним фон не считаем
    gl.uniform4f(u.u_shipA, sh ? 1 : 0, sh ? sh.scroll : 0, sh ? sh.a[0] : 0, sh ? sh.a[1] : 0);
    gl.uniform4f(u.u_shipB, 0, 0, sh && sh.b ? sh.b[0] : 1, sh && sh.b ? sh.b[1] : 0);
    gl.uniform4f(u.u_shipC, sh ? sh.bridge : 0, sh ? sh.n : 0, sh ? sh.alarm : 0, own);
    if (sh) { gl.uniform3fv(u.u_skin, sh.hull); gl.uniform3fv(u.u_hlamp, sh.lamp); }
    gl.uniform1i(u.u_sky, 6);
    const live = R.skyEvery && liveSky; // остановили — снова сама картина
    gl.uniform4fv(u.u_skyr, live ? SKY_RECT : WHOLE);
    gl.uniform1f(u.u_skyl, live ? 0 : Math.max(0, Math.log2(skyW * 0.5 / canvas.width) - 0.25));
    if (R.hall) disco.painter.hall(u, R.hall); else bindTex(6, live ? liveSky.tex : skyTex);
    waterUniforms(u);
    full();
    if (R.gpuParts) { gpuStop(); gpuStart('main'); }
    const t = msaa || T.scene;
    batchTo(t.fb, t.w, t.h, shx, shy, true);
    meaty = false;
    bindTex(5, stoneTex); bindTex(13, lampTex); bindTex(14, shadeTex); bindTex(1, T.a1.tex);
    // Всё, что у кадра общее для главной программы и программы плоти
    setFrame = u => {
      fieldY(u.u_vy); gl.uniform1f(u.u_gi, gi); gl.uniform1i(u.u_light, 3);
      gl.uniform1i(u.u_glow, 1); gl.uniform1f(u.u_gloss, gi && R.gloss ? 1 : 0);
      gl.uniform1f(u.u_solo, gi ? R.solo : 0);
      gl.uniform2f(u.u_res, canvas.width, canvas.height);
      gl.uniform3fv(u.u_amb, R.amb);
      gl.uniform1f(u.u_dark, R.dark);
      gl.uniform1i(u.u_ns, top.n);
      if (top.n) {
        for (let i = 0; i < top.n; i++) { top.ps[i * 3] = top.p[i * 3] + shx; top.ps[i * 3 + 1] = top.p[i * 3 + 1] + shy; top.ps[i * 3 + 2] = top.p[i * 3 + 2]; }
        gl.uniform3fv(u.u_sp, top.ps); gl.uniform4fv(u.u_sd, top.d); gl.uniform3fv(u.u_sc, top.c); gl.uniform1fv(u.u_sr, top.r); gl.uniform2fv(u.u_su, top.u);
      }
    };
    setFrame.time = time; setFrame(pMain.u);
  };

  // Прожекторы, которые светят на верх кирпичей в этом кадре (задаются до R.begin): x, y — источник в px поля,
  // r — его радиус, ang — ось луча, half — полуугол конуса (π и больше — светит во все стороны), soft — доля полуугла, на которой свет гаснет
  // к краю (как у R.giSpot), col — излучение.
  const top = { n: 0, p: new Float32Array(MAX_TOP * 3), ps: new Float32Array(MAX_TOP * 3), d: new Float32Array(MAX_TOP * 4), c: new Float32Array(MAX_TOP * 3), r: new Float32Array(MAX_TOP), u: new Float32Array(MAX_TOP * 2) };
  R.topLights = function (list) {
    top.n = Math.min(list.length, MAX_TOP);
    for (let i = 0; i < top.n; i++) {
      const s = list[i];
      top.p.set([s.x, s.y, s.r], i * 3);
      const half = s.tilt ? s.cone : s.half, soft = s.tilt ? 1 : s.soft; // tilt — приподнята и наклонена на столько рад, cone — полуугол её луча
      top.d.set(half < Math.PI ? [Math.cos(s.ang), Math.sin(s.ang), Math.cos(half), Math.cos(half * (1 - soft))] : [0, 0, -2, -1], i * 4);
      top.u.set(s.tilt ? [Math.cos(s.tilt), Math.sin(s.tilt)] : [1, 0], i * 2);
      top.c.set(s.col, i * 3);
      top.r[i] = R.shaded && s.sha >= 0 ? (s.sha + 0.5) / AK.Shadows.ROWS : -1;
    }
  };
  // Тени прожекторов в этом кадре (до R.topLights): n полосок из AK.Shadows.data, 0 — теней нет
  let shadeTex = null;
  R.shades = n => {
    R.shaded = n > 0;
    if (n) { bindTex(14, shadeTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, AK.Shadows.COLS, n, gl.RG, gl.FLOAT, AK.Shadows.data); }
  };
  function initShades() {
    shadeTex = gl.createTexture(); R.shaded = false;
    bindTex(14, shadeTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, AK.Shadows.COLS, AK.Shadows.ROWS, 0, gl.RG, gl.FLOAT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }

  // Вода в этом кадре (задаётся до R.begin): w — AK.Water или null. Рябь и пена уходят в текстуру RG16F
  // на четвёртом блоке. hull — ракетка в воде: [x, y, полудлина, радиус, высота мениска, ход] или null.
  const wat = { w: null, hull: null };
  let wTex = null, wTw = 0, wTh = 0;
  R.water = function (w, hull = null) { wat.w = w; wat.hull = hull; };
  function waterUniforms(u) {
    const w = wat.w;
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
    const b = bufs.list[bufs.i], need = nv * FL * 4;
    bufs.i = (bufs.i + 1) % bufs.list.length;
    gl.bindVertexArray(b.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, b.vbo);
    if (need > b.size) { b.size = Math.ceil(need * 1.2 / 65536) * 65536; gl.bufferData(gl.ARRAY_BUFFER, b.size, gl.DYNAMIC_DRAW); }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, nv * FL);
    if (ni * 4 > b.isize) { b.isize = Math.ceil(ni * 4.8 / 16384) * 16384; gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, b.isize, gl.DYNAMIC_DRAW); }
    gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, idx, 0, ni);
    gl.drawElements(gl.TRIANGLES, ni, gl.UNSIGNED_INT, 0);
    nv = ni = 0;
  }

  // waves — ударные волны: [x, y, радиус, сдвиг] в px поля
  const warp = new Float32Array(MAX_WARP * 4);
  R.end = function (aberration, flash, flashCol, waves = [], rift = null) {
    flush();
    if (R.gpuParts) { gpuStop(); gpuStart('post'); }
    gl.disable(gl.BLEND);
    if (msaa) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaa.fb);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.scene.fb);
      gl.blitFramebuffer(0, 0, msaa.w, msaa.h, 0, 0, msaa.w, msaa.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, DROP); // сцена сведена, хранить её по четыре точки на пиксель незачем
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
    const nw = Math.min(waves.length, MAX_WARP);
    for (let i = 0; i < nw; i++) { const q = waves[i]; warp.set([q[0] + frameShake[0], V1 - q[1] - frameShake[1], q[2], q[3]], i * 4); }
    gl.uniform1i(pComp.u.u_nw, nw);
    gl.uniform1f(pComp.u.u_vh, V1 - V0);
    if (nw) gl.uniform4fv(pComp.u.u_w, warp);
    gl.uniform4f(pComp.u.u_ra, ...(rift ? [rift.x + frameShake[0], V1 - rift.y - frameShake[1], rift.r, rift.twist] : [0, 0, 0, 0]));
    if (rift) gl.uniform3f(pComp.u.u_rb, rift.pinch, rift.wave, rift.t * 26);
    gl.uniform3fv(pComp.u.u_flashCol, flashCol || [1, 1, 1]);
    full();
    if (R.gi && R.giDebug >= 0) AK.GI.show(R.giDebug, 0.5);
    gl.activeTexture(gl.TEXTURE0);
    gpuStop(true);
    gpuN++;
  };

  // ---- Примитивы ----
  // Вершины кладём в data, а какие из них составляют треугольники — в idx: у четырёхугольника их четыре, а не шесть.
  function ensure(k) { if (nv + k > MAXV) flush(); }
  function vert(x, y, r, g, b, a, u, v, m) {
    const i = nv * FL;
    data[i] = x; data[i + 1] = y; data[i + 2] = r; data[i + 3] = g; data[i + 4] = b; data[i + 5] = a;
    data[i + 6] = u; data[i + 7] = v; data[i + 8] = m;
    bits[i + 9] = cl; data[i + 10] = ce0; data[i + 11] = ce1; data[i + 12] = ce2;
    nv++;
  }
  // Вершина без узора, цвета color
  function dot(x, y) {
    const i = nv * FL;
    data[i] = x; data[i + 1] = y; data[i + 2] = cr; data[i + 3] = cg; data[i + 4] = cb; data[i + 5] = ca;
    data[i + 6] = data[i + 7] = data[i + 8] = 0;
    bits[i + 9] = cl; data[i + 10] = data[i + 11] = data[i + 12] = 0;
    nv++;
  }
  // Треугольник из трёх последних вершин и четырёхугольник из четырёх
  function face3() { idx[ni] = nv - 3; idx[ni + 1] = nv - 2; idx[ni + 2] = nv - 1; ni += 3; }
  function face4() {
    const a = nv - 4;
    idx[ni] = idx[ni + 3] = a; idx[ni + 1] = a + 1; idx[ni + 2] = idx[ni + 4] = a + 2; idx[ni + 5] = a + 3;
    ni += 6;
  }
  // Веер: вершина c и n вершин по кругу сразу за ней
  function around(c, n) {
    for (let i = 1; i <= n; i++) { idx[ni++] = c; idx[ni++] = c + i; idx[ni++] = c + (i < n ? i + 1 : 1); }
  }
  // Лента — рисунок, записанный один раз: пока он не изменился, повторяем готовые вершины, а не считаем их заново.
  // fresh — пора записать снова (draw рисует как обычно), dx, dy — насколько рисунок с тех пор сдвинулся.
  R.tape = () => ({ v: null, i: null, nv: 0, ni: 0, gi: false });
  R.play = (tp, fresh, draw, dx = 0, dy = 0) => {
    if (!fresh && tp.nv && tp.gi === R.gi) {
      ensure(tp.nv);
      data.set(tp.nv * FL === tp.v.length ? tp.v : tp.v.subarray(0, tp.nv * FL), nv * FL);
      if (dx || dy) for (let k = nv * FL, e = k + tp.nv * FL; k < e; k += FL) { data[k] += dx; data[k + 1] += dy; }
      for (let k = 0, n = tp.ni, q = tp.i; k < n; k++) idx[ni + k] = q[k] + nv;
      nv += tp.nv; ni += tp.ni;
      R.lit(0);
      return;
    }
    if (nv > MAXV / 2) flush();
    const v0 = nv, i0 = ni;
    draw();
    tp.nv = 0;
    if (nv <= v0 || ni <= i0) return; // нечего записывать, или буфер по дороге ушёл в отрисовку
    const n = nv - v0, m = ni - i0;
    if (!tp.v || tp.v.length < n * FL) tp.v = new Float32Array(Math.ceil(n * 1.25) * FL);
    if (!tp.i || tp.i.length < m) tp.i = new Uint32Array(Math.ceil(m * 1.25));
    tp.v.set(data.subarray(v0 * FL, nv * FL));
    for (let k = 0; k < m; k++) tp.i[k] = idx[i0 + k] - v0;
    tp.nv = n; tp.ni = m; tp.gi = R.gi;
  };
  // Рисунок draw, увеличенный в k раз вокруг точки (x, y)
  R.zoom = (x, y, k, draw) => {
    if (nv > MAXV / 2) flush();
    const v0 = nv;
    draw();
    for (let i = v0 * FL, e = nv * FL; i < e; i += FL) { data[i] = x + (data[i] - x) * k; data[i + 1] = y + (data[i + 1] - y) * k; }
  };
  // Нарисованное в draw — со сдвигом на dx, dy
  R.nudge = (dx, dy, draw) => {
    if (nv > MAXV / 2) flush();
    const v0 = nv;
    draw();
    for (let i = v0 * FL, e = nv * FL; i < e; i += FL) { data[i] += dx; data[i + 1] += dy; }
  };
  let ce0 = 0, ce1 = 0, ce2 = 0; // края кирпича у следующей вершины (R.bevelM, R.faceM)

  // Освещение следующих примитивов: k — доля освещения (0 — светится сам, 1 — только отражает свет),
  // ox, oy — смещение в px, откуда брать свет (для граней, обращённых наружу); top — это верх кирпича,
  // и на него светят прожекторы (см. R.topLights). Всё — в четырёх байтах: доли по 1/255, смещения до ±7,9 px по 1/16.
  R.lit = (k = 0, ox = 0, oy = 0, top = 0) => {
    cl = k || top ? (Math.round(k * 255) | Math.round(ox * 16 + 128) << 8 | Math.round(oy * 16 + 128) << 16 | Math.round(top * 255) << 24) >>> 0 : DARK;
  };

  // add: 0 — обычное смешивание, 1 — аддитивное (свечение). R.fade(f) делает всё, что рисуется дальше, в f раз
  // прозрачнее (стекло, призрачные кирпичи); R.fade(1) — обратно.
  let fade = 1;
  R.fade = f => { fade = f; };
  R.color = (r, g, b, a = 1, add = 0) => { a *= fade; cr = r * a; cg = g * a; cb = b * a; ca = a * (1 - add); };
  R.color2 = (r, g, b, a = 1, add = 0) => { a *= fade; dr = r * a; dg = g * a; db = b * a; da = a * (1 - add); };

  R.tri = (x0, y0, x1, y1, x2, y2) => { ensure(3); dot(x0, y0); dot(x1, y1); dot(x2, y2); face3(); };
  function quad(x0, y0, x1, y1, x2, y2, x3, y3) { ensure(4); dot(x0, y0); dot(x1, y1); dot(x2, y2); dot(x3, y3); face4(); }
  R.quad = quad;
  R.rect = (x, y, w, h) => quad(x, y, x + w, y, x + w, y + h, x, y + h);

  // Четырёхугольник с градиентом: первые две вершины цвета color, вторые две — color2
  R.quadG = (x0, y0, x1, y1, x2, y2, x3, y3) => {
    ensure(4);
    dot(x0, y0); dot(x1, y1);
    vert(x2, y2, dr, dg, db, da, 0, 0, 0); vert(x3, y3, dr, dg, db, da, 0, 0, 0);
    face4();
  };
  // Продолжение ленты: четырёхугольник, приставленный ко второму краю прошлого quadG (или moreG). Прошлый край уже
  // записан, поэтому вершин всего две; сразу перед этим нельзя рисовать ничего другого.
  R.moreG = (x2, y2, x3, y3) => {
    if (nv + 2 > MAXV) { const edge = data.slice((nv - 2) * FL, nv * FL); flush(); data.set(edge); nv = 2; }
    vert(x2, y2, dr, dg, db, da, 0, 0, 0); vert(x3, y3, dr, dg, db, da, 0, 0, 0);
    const a = nv - 4;
    idx[ni] = idx[ni + 3] = a + 1; idx[ni + 1] = a; idx[ni + 2] = idx[ni + 4] = a + 2; idx[ni + 5] = a + 3;
    ni += 6;
  };
  // Нить через точки (x, y) с номерами from, from + step… — n штук; w — толщина, a — непрозрачность в каждой точке
  // (цвет — от color). Соседние отрезки сходятся в одних вершинах, поэтому изгибы должны быть плавными.
  R.thread = (x, y, a, from, step, n, w) => {
    ensure(n * 2);
    for (let k = 0, i = from; k < n; k++, i += step) {
      const p = k ? i - step : i, q = k < n - 1 ? i + step : i;
      let dx = x[q] - x[p], dy = y[q] - y[p];
      const l = (w * 0.5) / (Math.sqrt(dx * dx + dy * dy) || 1), s = a[i];
      dx *= l; dy *= l;
      vert(x[i] - dy, y[i] + dx, cr * s, cg * s, cb * s, ca * s, 0, 0, 0);
      vert(x[i] + dy, y[i] - dx, cr * s, cg * s, cb * s, ca * s, 0, 0, 0);
      if (k) {
        idx[ni] = nv - 4; idx[ni + 1] = idx[ni + 3] = nv - 3; idx[ni + 2] = idx[ni + 5] = nv - 2; idx[ni + 4] = nv - 1;
        ni += 6;
      }
    }
  };
  // Мягкая лента через те же точки: w[i] — полуширина, a[i] — яркость посередине; к обоим краям свет сходит на нет
  R.ribbon = (x, y, w, a, n) => {
    ensure(n * 3);
    for (let i = 0; i < n; i++) {
      const p = i ? i - 1 : 0, q = i < n - 1 ? i + 1 : i;
      let dx = x[q] - x[p], dy = y[q] - y[p];
      const l = w[i] / (Math.sqrt(dx * dx + dy * dy) || 1), s = a[i];
      dx *= l; dy *= l;
      vert(x[i] - dy, y[i] + dx, 0, 0, 0, 0, 0, 0, 0);
      dot(x[i], y[i]);
      if (s !== 1) { const k = (nv - 1) * FL; data[k + 2] *= s; data[k + 3] *= s; data[k + 4] *= s; data[k + 5] *= s; }
      vert(x[i] + dy, y[i] - dx, 0, 0, 0, 0, 0, 0, 0);
      if (i) for (let k = nv - 6; k < nv - 4; k++) {
        idx[ni] = k; idx[ni + 1] = idx[ni + 3] = k + 1; idx[ni + 2] = idx[ni + 5] = k + 3; idx[ni + 4] = k + 4;
        ni += 6;
      }
    }
  };
  // Прямоугольник с градиентом по вертикали: color сверху, color2 снизу.
  R.rectV = (x, y, w, h) => R.quadG(x, y, x + w, y, x + w, y + h, x, y + h);

  // Сетка: точки xy (x, y), у каждой свой цвет из rgba (r, g, b, a) — плавная светотень по объёмному телу; без rgba —
  // силуэт цвета color. quads — n номеров точек, по четыре на четырёхугольник, по порядку рисования.
  let place = new Int32Array(1024);
  R.mesh = (xy, rgba, quads, n) => {
    const points = xy.length / 2;
    ensure(points);
    if (place.length < points) place = new Int32Array(points);
    place.fill(-1, 0, points);
    for (let k = 0; k < n; k += 4) {
      for (let j = k; j < k + 4; j++) {
        const i = quads[j];
        if (place[i] >= 0) continue;
        place[i] = nv;
        if (rgba) { const a = rgba[i * 4 + 3] * fade; vert(xy[i * 2], xy[i * 2 + 1], rgba[i * 4] * a, rgba[i * 4 + 1] * a, rgba[i * 4 + 2] * a, a, 0, 0, 0); }
        else dot(xy[i * 2], xy[i * 2 + 1]);
      }
      const a = place[quads[k]], c = place[quads[k + 2]];
      idx[ni] = idx[ni + 3] = a; idx[ni + 1] = place[quads[k + 1]]; idx[ni + 2] = idx[ni + 4] = c; idx[ni + 5] = place[quads[k + 3]];
      ni += 6;
    }
  };

  // ---- Кирпич с материалом (FS_MAIN material) ----
  // Ребро фаски i (вершины i → j): снаружи (A, B) — край, внутри (C, D) — грань. lo — внешний многоугольник
  // в координатах кирпича, li — внутренний, (ou, ov) — сдвиг-сид узора, eg — R.edges кирпича.
  R.MAT_STONE = MAT_STONE; R.MAT_METAL = MAT_METAL; R.MAT_GLASS = MAT_GLASS - 1; // у выпуклой грани номер на единицу больше
  function bevelVert(world, local, i, u, v, mat, eg, e) {
    ce0 = eg[e]; ce1 = eg[e + 1]; ce2 = eg[e + 2];
    vert(world[i], world[i + 1], cr, cg, cb, ca, local[i] + u, local[i + 1] + v, mat);
  }
  R.bevelM = (wo, wi, lo, li, i, j, ou, ov, mat, eg) => {
    ensure(4);
    const i2 = i * 2, j2 = j * 2, e = i * 12;
    bevelVert(wo, lo, i2, ou, ov, mat, eg, e);
    bevelVert(wo, lo, j2, ou, ov, mat, eg, e + 3);
    bevelVert(wi, li, j2, ou, ov, mat, eg, e + 6);
    bevelVert(wi, li, i2, ou, ov, mat, eg, e + 9);
    face4();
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
    const n = v.length / 2, own = cl;
    ensure(n + 1);
    ce0 = bw; ce1 = ce2 = 99;
    let hx = 1, hy = 1;
    if (R.gloss) { // грань выпуклая: у каждой вершины — наклон от середины наружу
      mat++;
      for (let i = 0; i < n * 2; i += 2) { hx = Math.max(hx, Math.abs(v[i] - cx)); hy = Math.max(hy, Math.abs(v[i + 1] - cy)); }
    }
    vert(cx, cy, dr, dg, db, da, ou, ov, mat);
    for (let i = 0; i < n; i++) {
      const x = v[i * 2], y = v[i * 2 + 1], dx = x - cx, dy = y - cy;
      const l = Math.hypot(dx, dy) || 1, s = 1 + k * ((dx * lx + dy * ly) / l);
      if (R.gloss) cl = ((own & 0xff0000ff) | Math.round(dx / hx * DOME * 16 + 128) << 8 | Math.round(dy / hy * DOME * 16 + 128) << 16) >>> 0;
      vert(x, y, cr * s, cg * s, cb * s, ca, li[i * 2] + ou, li[i * 2 + 1] + ov, mat);
    }
    around(nv - n - 1, n);
    ce0 = ce1 = ce2 = 0; cl = own;
  };

  // Живая плоть (flesh-gl.js M). R.tint — что уйдёт материалу вместо цвета. meatPoly — выпуклый контур v (точки поля) вокруг (cx, cy), его же точки
  // в координатах материала — li, ou, ov — сдвиг узора, e — ещё одно число материалу. meatDisc — круг или эллипс с полуосями (ax, ay), (bx, by).
  // meatStrip — жгут: p — x, y, полуширина по точкам
  let t0 = 1, t1 = 1, t2 = 1, t3 = 1;
  R.tint = (a, b, c, d = 0) => { t0 = a; t1 = b; t2 = c; t3 = d; };
  const fresh = (x, y, u, v, m) => vert(x, y, t0, t1, t2, t3, u, v, m);
  R.meatPoly = (m, v, n, li, cx, cy, ou = 0, ov = 0, e = 0) => {
    ensure(n + 1);
    ce0 = ce1 = 0; ce2 = e; fresh(cx, cy, ou, ov, m);
    for (let i = 0; i < n; i++) { const x = v[i * 2], y = v[i * 2 + 1], dx = x - cx, dy = y - cy, l = Math.hypot(dx, dy) || 1; ce0 = dx / l; ce1 = dy / l; fresh(x, y, (li ? li[i * 2] : dx) + ou, (li ? li[i * 2 + 1] : dy) + ov, m); }
    around(nv - n - 1, n); ce0 = ce1 = ce2 = 0;
  };
  // Без выпуклости — ткань между клетками
  R.meatFlat = (m, v, n, li, ou = 0, ov = 0) => { ensure(n); for (let i = 0; i < n; i++) fresh(v[i * 2], v[i * 2 + 1], li[i * 2] + ou, li[i * 2 + 1] + ov, m); const c = nv - n; for (let i = 2; i < n; i++) { idx[ni++] = c; idx[ni++] = c + i - 1; idx[ni++] = c + i; } };
  R.meatDisc = (m, x, y, ax, ay, bx, by, ou = 0, ov = 0, e = 0) => {
    ensure(4); ce2 = e; const la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1, k = 1.06;
    for (const [i, j] of CORNER) { const dx = (i * ax + j * bx) * k, dy = (i * ay + j * by) * k; ce0 = (i * ax / la + j * bx / lb) * k; ce1 = (i * ay / la + j * by / lb) * k; fresh(x + dx, y + dy, dx + ou, dy + ov, m); }
    face4(); ce0 = ce1 = ce2 = 0;
  };
  const CORNER = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  R.meatStrip = (m, p, n, ou = 0, e = 0, turn = false) => { // turn — узор вдоль жгута, а не поперёк
    ensure(n * 2); ce2 = e; let way = 0; const own = typeof e === 'object'; // e — число на весь жгут или своё у каждой точки
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3, x = p[i * 3], y = p[i * 3 + 1], w = p[i * 3 + 2], dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
      if (i) way += Math.hypot(x - p[i * 3 - 3], y - p[i * 3 - 2]);
      if (own) ce2 = e[i];
      for (const s of [-1, 1]) { ce0 = nx * s * 1.04; ce1 = ny * s * 1.04; fresh(x + nx * w * s * 1.04, y + ny * w * s * 1.04, turn ? ou + way : ou + s * w, turn ? s * w : way, m); }
      if (i) { const k = nv - 4; idx[ni++] = k; idx[ni++] = k + 1; idx[ni++] = k + 2; idx[ni++] = k + 1; idx[ni++] = k + 3; idx[ni++] = k + 2; }
    }
    ce0 = ce1 = ce2 = 0;
  };
  // Деталь осколка q (shards.js S.mesh): вершины q.v по 10 чисел, треугольники q.ix; центр осколка в (x, y), поворот — (c, s). Цвет идёт
  // от color2 в центре кирпича к color у края грани, и край, обращённый к свету (lx, ly), светлее на k, — так же,
  // как в R.faceM; у фаски и скола цвет один. Узор и края — те же, что были у целого кирпича. sc — масштаб.
  R.shard = (q, x, y, c, s, sc, lx, ly, k, ou, ov, mat) => {
    const v = q.v, n = v.length, ix = q.ix, m = ix.length, cs = c * sc, ss = s * sc;
    const kx = k * (c * lx + s * ly), ky = k * (c * ly - s * lx); // свет — в координатах кирпича
    ensure(n / 10);
    for (let j = 0; j < m; j++) idx[ni + j] = ix[j] + nv;
    ni += m;
    let o = nv * FL;
    for (let i = 0; i < n; i += 10, o += FL) {
      const px = v[i], py = v[i + 1], t = v[i + 7], e = 1 - t, f = t * (1 + v[i + 8] * kx + v[i + 9] * ky);
      data[o] = x + px * cs - py * ss; data[o + 1] = y + px * ss + py * cs;
      data[o + 2] = cr * f + dr * e; data[o + 3] = cg * f + dg * e; data[o + 4] = cb * f + db * e; data[o + 5] = ca;
      data[o + 6] = v[i + 2] + ou; data[o + 7] = v[i + 3] + ov; data[o + 8] = mat;
      bits[o + 9] = cl; data[o + 10] = v[i + 4]; data[o + 11] = v[i + 5]; data[o + 12] = v[i + 6];
    }
    nv += n / 10;
  };
  // Капсула взрывного кирпича (FS_MAIN cell): w, h — половины сторон, (c, s) — поворот с масштабом, seed — сдвиг цикла,
  // arm — запуск, 0…1
  R.cell = (x, y, c, s, w, h, t, seed, arm) => {
    ensure(4);
    ce0 = w; ce1 = h; ce2 = arm;
    const W1 = w + 1, H1 = h + 1;
    for (const [u, v] of [[-W1, -H1], [W1, -H1], [W1, H1], [-W1, H1]]) vert(x + u * c - v * s, y + u * s + v * c, t, seed, 0, fade, u, v, CELL);
    face4();
    ce0 = ce1 = ce2 = 0;
  };
  // Контур v, видный целиком из точки (x, y): веер из неё — для невыпуклых осколков
  R.fan = (v, x, y) => {
    const n = v.length / 2;
    ensure(n + 1);
    dot(x, y);
    for (let i = 0; i < n; i++) dot(v[i * 2], v[i * 2 + 1]);
    around(nv - n - 1, n);
  };

  R.poly = v => {
    const n = v.length / 2;
    ensure(n);
    for (let i = 0; i < n; i++) dot(v[i * 2], v[i * 2 + 1]);
    for (let i = 1, a = nv - n; i < n - 1; i++) { idx[ni++] = a; idx[ni++] = a + i; idx[ni++] = a + i + 1; }
  };

  // Веер из центра (cx,cy) цвета color2 к краям цвета color, с куполообразной подсветкой краёв.
  // lx,ly — направление на свет; k — сила.
  R.polyShade = (v, cx, cy, lx, ly, k) => {
    const n = v.length / 2;
    ensure(n + 1);
    vert(cx, cy, dr, dg, db, da, 0, 0, 0);
    for (let i = 0; i < n; i++) {
      const x = v[i * 2], y = v[i * 2 + 1], dx = x - cx, dy = y - cy;
      const s = 1 + k * ((dx * lx + dy * ly) / (Math.hypot(dx, dy) || 1));
      vert(x, y, cr * s, cg * s, cb * s, ca, 0, 0, 0);
    }
    around(nv - n - 1, n);
  };

  // Дымка луча лампы из (x, y): ось под углом ang, полуугол half (острый), длина len, color — цвет у источника; seed — сдвиг
  // струй. Рисуется треугольником: у четырёхугольника вдвое больше точек, и половина из них пустые
  R.beam = (x, y, ang, half, len, seed = 0, row = -1) => { // row — полоска теней (shadows.js)
    ensure(4);
    const c = Math.cos(ang), s = Math.sin(ang), tg = Math.max(0.05, Math.tan(half) - GLASS / 250), h = GLASS + tg * len, m = HAZE + (row + 1) / 32; // в 250 px от лампы луч такой же ширины, как из точки
    const put = (d, q) => vert(x + d * c - q * s, y + d * s + q * c, cr, cg, cb, ca, d, q, m);
    ce0 = tg; ce1 = len; ce2 = seed;
    put(0, -GLASS); put(len, -h); put(len, h); put(0, GLASS);
    face4();
    ce0 = ce1 = ce2 = 0;
  };

  // Пятно на стене от приподнятой лампы (см. raised): ang — куда она смотрит, tilt — наклон, half — полуугол луча
  const POOL_X = [0, 0.07, 0.25, 0.55, 0.85, 1];
  R.RISE = RISE;
  R.pool = (x, y, ang, tilt, half) => {
    const c = Math.cos(ang), s = Math.sin(ang), a = RISE / Math.tan(tilt + half), b = Math.min(530, tilt > half + 0.02 ? RISE / Math.tan(tilt - half) : 530);
    ce0 = Math.cos(tilt); ce1 = Math.sin(tilt); ce2 = Math.cos(half);
    const n = POOL_X.length, put = (d, q) => vert(x + d * c - q * s, y + d * s + q * c, cr, cg, cb, ca, d, q, POOL);
    ensure(2 * n);
    for (const k of POOL_X) { // край пятна — где конус луча пересекает стену
      const d = a + (b - a) * k, e = (d * ce0 + RISE * ce1) / ce2, w = 1.04 * Math.sqrt(Math.max(0, e * e - d * d - RISE * RISE)) + 1;
      put(d, -w); put(d, w);
    }
    for (let i = 0, v = nv - 2 * n; i < n - 1; i++, v += 2) { idx[ni++] = v; idx[ni++] = v + 1; idx[ni++] = v + 2; idx[ni++] = v + 2; idx[ni++] = v + 1; idx[ni++] = v + 3; }
    ce0 = ce1 = ce2 = 0;
  };

  // Прожектор на шарнире (x, y), луч под углом ang; up — −1, если он зеркальный (на правой стене); unit — px в мерке модели; f — кадр; ahead — на
  // сколько мерок середина кадра впереди шарнира; (r, g, b) — свет лампы, shade — насколько светел корпус
  R.spot = (x, y, ang, up, unit, f, ahead, r, g, b, shade, cut) => { // cut — [nx, ny, d]: рисуем только там, где nx·x + ny·y > d
    const c = Math.cos(ang) * unit, s = Math.sin(ang) * unit;
    let n = 0;
    const put = (px, py, u, v) => { edge[n++] = px; edge[n++] = py; edge[n++] = u; edge[n++] = v; };
    for (let i = 0; i < 4; i++) {
      const u = i === 1 || i === 2 ? 1 : 0, v = i > 1 ? 1 : 0, p = ahead + (u - 0.5) * SPOT_W, q = (v - 0.5) * SPOT_W * up;
      box[i * 4] = x + p * c - q * s; box[i * 4 + 1] = y + p * s + q * c; box[i * 4 + 2] = u; box[i * 4 + 3] = v;
    }
    for (let i = 0; i < 16; i += 4) {
      const j = (i + 4) % 16, a = cut ? cut[0] * box[i] + cut[1] * box[i + 1] - cut[2] : 1, d = cut ? cut[0] * box[j] + cut[1] * box[j + 1] - cut[2] : 1;
      if (a > 0) put(box[i], box[i + 1], box[i + 2], box[i + 3]);
      if (a > 0 !== d > 0) { const k = a / (a - d), m = o => box[i + o] + (box[j + o] - box[i + o]) * k; put(m(0), m(1), m(2), m(3)); }
    }
    ce0 = f; ce1 = shade;
    for (let i = 4; i + 4 < n; i += 8) { // веером от первой вершины; нечётный хвост — треугольник
      ensure(4);
      for (const o of [0, i, i + 4, i + 8 < n ? i + 8 : i + 4]) vert(edge[o], edge[o + 1], r, g, b, 1, edge[o + 2], edge[o + 3], SPOT);
      face4();
    }
    ce0 = ce1 = 0;
  };
  const box = new Float32Array(16), edge = new Float32Array(32);
  const SPOT_W = 3.6; // сторона кадра, мерок

  R.line = (x0, y0, x1, y1, w) => {
    let dx = x1 - x0, dy = y1 - y0;
    const l = Math.sqrt(dx * dx + dy * dy) || 1;
    dx = (-dy / l) * w * 0.5; dy = ((x1 - x0) / l) * w * 0.5;
    quad(x0 + dx, y0 + dy, x1 + dx, y1 + dy, x1 - dx, y1 - dy, x0 - dx, y0 - dy);
  };

  function sprite(x, y, r, m) {
    ensure(4);
    vert(x - r, y - r, cr, cg, cb, ca, -1, -1, m); vert(x + r, y - r, cr, cg, cb, ca, 1, -1, m);
    vert(x + r, y + r, cr, cg, cb, ca, 1, 1, m); vert(x - r, y + r, cr, cg, cb, ca, -1, 1, m);
    face4();
  }
  R.soft = (x, y, r) => sprite(x, y, r, 1);
  R.disc = (x, y, r) => sprite(x, y, r, 2);
  R.sphere = (x, y, r) => sprite(x, y, r, 3);
  // Эллипс с полуосями-векторами (ax, ay) и (bx, by); чуть шире, потому что край у disc тает внутрь
  R.oval = (x, y, ax, ay, bx, by) => {
    ensure(4);
    ax *= 1.1; ay *= 1.1; bx *= 1.1; by *= 1.1;
    vert(x - ax - bx, y - ay - by, cr, cg, cb, ca, -1, -1, 2); vert(x + ax - bx, y + ay - by, cr, cg, cb, ca, 1, -1, 2);
    vert(x + ax + bx, y + ay + by, cr, cg, cb, ca, 1, 1, 2); vert(x - ax + bx, y - ay + by, cr, cg, cb, ca, -1, 1, 2);
    face4();
  };
  // Кольцо; thick — относительная толщина (0..1)
  R.ring = (x, y, r, thick) => sprite(x, y, r, 4 + U_clamp(thick, 0.01, 0.99));
  const U_clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

  AK.R = R;
})(window.AK);
