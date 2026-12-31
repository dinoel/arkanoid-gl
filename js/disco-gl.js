'use strict';
// Видеокарта «Последнего танца» (правила — disco.js, что где стоит — disco-draw.js): зеркальный шар, его пятна на стенах и летящие
// зеркала. Что внутри шара — disco-works.js, как его лампа светит наружу и ключ — disco-mech.js.
//
// Пятна — честные отражения, но лучи никто не ищет. Для точки стены и прожектора известно, как должно быть повёрнуто зеркало, чтобы
// свет из него попал сюда: ровно посередине между ними. Шар повёрнут на φ — значит, известно и какое это зеркало. Если его
// собственный наклон близок к нужному, здесь пятно. Одна формула на прожектор — и пятна сами плывут, гаснут вместе с
// выбитым зеркалом, дробятся с расколотым и гнутся на колоннах. Считаются в треть размера экрана: у зайчика мягкий край.
//
// Изнутри шара светит лампа шкатулки. Свет выходит через выбитые зеркала: куда — записано в карте направлений (FS_MAP), её читают и
// стены (пятна света с тенями зубьев), и сырой воздух (лучи).
//
// Зал снят заранее (tools/disco): краска, три света по отдельности и глубина. Третий свет — от точки на месте шара — и есть то, на что
// умножаются пятна, поэтому на лепнине у них настоящие тени. Сам зал рисует renderer.js (FS_BG, вариант HALL) функцией hall() отсюда.
(function (AK) {
  const D = AK.Disco, M = AK.DiscoMech, W = AK.DiscoWorks, { X, Y, R, BELTS, ROUND, ROWS } = D;
  const EYE = 16, UNIT = 100, BOX = [-20, -140, 760, 1740]; // tools/disco/hall.py: расстояние до глаза, px в единице, что снято (x, y, ширина, высота)
  const LAMPS = 8, BALLS = 3, FL = 12, MAX = 6 * 420;
  const DIR = 'art/disco/', FILES = ['paint.webp', 'light.webp', 'depth.png'];
  // Гости (tools/disco/guests.py): листы, кадров в ряд и рядов, кадр в мерках гостя — слева, справа, верх, низ
  const GUESTS = {
    ghosts: { files: ['ghosts.webp'], cols: 6, rows: 4, box: [-80, 80, -90, 84] },
    bow: { files: ['bow.webp'], cols: 4, rows: 2, box: [-104, 96, -90, 84] }, // те же призраки в финале: расступились и кланяются
    octo: { files: ['octo.webp', 'octo-lit.webp'], cols: 5, rows: 3, box: [-104, 92, -116, 34] },
    lustre: { files: ['lustre.webp', 'lustre-lit.webp'], cols: 1, rows: 1, box: [-60, 60, -62, 62] },
  };
  const Q = AK.DiscoGL = { LAMPS, BALLS, FL, FILES, BOX, EYE, GUESTS };
  const f1 = v => (Number.isInteger(v) ? v + '.0' : String(v));

  // Общее: где в зале точка, зеркало по направлению, цвет зала. Координаты зала: середина шара — ноль, y вверх, z к зрителю
  const LIB = `
  const float PI = 3.14159265, TAU = 6.2831853, EYE = ${f1(EYE)}, RB = ${f1(R / UNIT)};
  const vec2 C = vec2(${f1(X)}, ${f1(Y)});
  // Пятно прожектора на шаре: x, y — поперёк луча, z — на сколько луч мимо середины, w — его полуширина (в радиусах шара)
  float beamOn(vec4 b, vec2 m) { return 1.0 - smoothstep(b.w - 0.30, b.w + 0.12, abs(dot(m, b.xy) - b.z)); }
  const float ROWN[${BELTS}] = float[${BELTS}](${ROWS.map(q => f1(q.n)).join(', ')});
  float h11(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
  vec3 h13(float n) { return fract(sin(vec3(n, n + 17.3, n + 41.7) * 12.9898) * vec3(43758.5453, 28001.83, 50849.41)); }
  vec2 toField(vec3 p) { float k = EYE / (EYE - p.z); return C + vec2(p.x, -p.y) * k * ${f1(UNIT)}; }
  vec3 mirror(float la, float ln) { float c = cos(la); return vec3(c * sin(ln), sin(la), c * cos(ln)); }`;
  const HALL = `
  uniform sampler2D u_hp, u_hl, u_hs, u_hr; // краска (a — не стекло), свет (r — море, g — бра, b — шар; a — не вода), пятна, лучи от шара к пятнам
  uniform vec3 u_csea, u_clamp, u_cball; uniform vec4 u_hv; // цвета светов; u_hv: верх холста, его высота (px поля), время, рассвет 0…1
  uniform vec4 u_hlens; // шкатулка гнёт то, что за ней: x, y, квадрат радиуса кольца Эйнштейна, 0
  float hh(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float hn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }
  // Что за окнами: толща воды с косым светом сверху; в финале лайнер всплывает — вода уходит вниз, а за ней рассвет
  vec3 outside(vec2 p) {
    float t = u_hv.z, y = clamp((p.y - 60.0) / 640.0, 0.0, 1.0), rise = u_hv.w;
    float x = p.x + p.y * 0.35, ray = hn(vec2(x * 0.014 + t * 0.05, t * 0.07)) * 0.6 + hn(vec2(x * 0.045 - t * 0.06, 3.0 + t * 0.1)) * 0.4;
    vec3 deep = mix(vec3(0.05, 0.36, 0.45), vec3(0.006, 0.055, 0.10), pow(y, 0.7)) + vec3(0.05, 0.26, 0.30) * smoothstep(0.45, 0.95, ray) * (1.0 - y);
    if (rise <= 0.0) return deep;
    float line = mix(-60.0, 640.0, rise) + 7.0 * sin(p.x * 0.03 + t * 1.3) + 4.0 * sin(p.x * 0.07 - t * 1.9);
    vec3 sky = mix(vec3(1.0, 0.62, 0.30), vec3(0.32, 0.42, 0.72), smoothstep(560.0, 120.0, p.y)) * 0.95 + vec3(1.0, 0.75, 0.4) * exp(-length((p - vec2(360.0, 500.0)) / vec2(200.0, 90.0)) * 2.2);
    return mix(sky, deep * (1.0 + 1.2 * rise), smoothstep(line - 3.0, line + 3.0, p.y));
  }
  float wetness(float dry) { return 0.25 + 0.75 * dry; } // под водой лучи глохнут
  vec2 huv(vec2 p) { return (p - vec2(${f1(BOX[0])}, ${f1(BOX[1])})) / vec2(${f1(BOX[2])}, ${f1(BOX[3])}); }
  vec3 spotsAt(vec2 p) { return textureLod(u_hs, vec2(p.x / 720.0, 1.0 - (p.y - u_hv.x) / u_hv.y), 0.0).rgb; }
  // Цвет сухого зала в точке снимка p (px поля). add — свет игры, который тоже падает на стены; wet — здесь вода
  vec3 hall(vec2 p, float lod, vec3 add, out float wet) {
    vec2 uv = huv(p);
    vec4 a = textureLod(u_hp, uv, lod), l = textureLod(u_hl, uv, lod);
    wet = 1.0 - l.a;
    vec3 c = a.rgb * a.rgb * (u_csea * l.r * l.r + u_clamp * l.g * l.g + u_cball * l.b * l.b + spotsAt(p) * l.b + add);
    if (a.a < 0.995) c = mix(outside(p) + spotsAt(p) * 0.13, c, a.a); // стёкла пыльные: свет на них виден, но слабо
    return c + textureLod(u_hr, vec2(p.x / 720.0, 1.0 - (p.y - u_hv.x) / u_hv.y), 0.0).rgb * wetness(l.a);
  }`;
  Q.LIB = LIB; Q.HALL = HALL;

  // ---------- Пятна ----------
  const FS_SPOTS = `#version 300 es
  precision highp float;
  in vec2 v_uv; out vec4 o;
  uniform sampler2D u_z, u_st; uniform vec4 u_v; uniform float u_phi, u_rain; // u_v: верх холста, высота (px поля), стянуто к шару, закручено; u_rain — радуга от люстры
  uniform int u_n; uniform vec3 u_l[${LAMPS}]; uniform vec3 u_c[${LAMPS}]; uniform vec4 u_bm[${LAMPS}];
  uniform vec2 u_lean; // косинус и синус наклона: шар качнулся. Всё считается так, будто наклонился зал, а он висит ровно; лампы приходят уже повёрнутые
  uniform sampler2D u_lm; uniform vec3 u_lc; uniform float u_bend; uniform mat3 u_ball; uniform vec2 u_mid; // карта света изнутри, его цвет и на сколько рад лучи загибает у шкатулки
  ${LIB}
  ${W.SHADE}
  float patchAt(vec2 q, float s) { vec2 d = max(abs(q) - s * 0.62, 0.0); return 1.0 - smoothstep(0.0, s * 0.5, length(d)); }
  void main() {
    vec2 p = vec2(v_uv.x * 720.0, u_v.x + (1.0 - v_uv.y) * u_v.y), d = p - u_mid; // u_mid — где сейчас середина шара
    float r = length(d), k = exp(-r / 300.0), a = u_v.w * k;
    d = mat2(cos(a), sin(a), -sin(a), cos(a)) * d * (1.0 + u_v.z * k);
    float s = texture(u_z, (u_mid + d - vec2(${f1(BOX[0])}, ${f1(BOX[1])})) / vec2(${f1(BOX[2])}, ${f1(BOX[3])})).r;
    vec2 q0 = ((u_mid - C + d) * s - (u_mid - C)) / ${f1(UNIT)}; vec3 P = vec3(q0.x, -q0.y, EYE - EYE * s);
    float dist = max(length(P), 0.5);
    vec3 w = P / dist, sum = vec3(0.0);
    w.xy = vec2(w.x * u_lean.x + w.y * u_lean.y, w.y * u_lean.x - w.x * u_lean.y);
    for (int i = 0; i < u_n; i++) {
      vec3 l = u_l[i], h = w + l;
      float hl = length(h);
      if (hl < 0.12) continue; // за шаром, в его тени
      h /= hl;
      float bc = (0.5 - asin(clamp(h.y, -1.0, 1.0)) / PI) * ${f1(BELTS * 2)}, bf = min(floor(bc), ${f1(BELTS * 2 - 1)});
      int belt = int(bf) / 2;
      float n = ROWN[belt] * 2.0, lf = floor(fract((atan(h.x, h.z) - u_phi) / TAU) * n);
      vec4 st = texelFetch(u_st, ivec2(int(lf) / 2, belt), 0);
      if (st.r < 0.1) continue;
      float ln = (lf + 0.5) / n * TAU + u_phi, id = bf * 57.0 + lf;
      vec3 m = mirror(PI * (0.5 - (bf + 0.5) / ${f1(BELTS * 2)}), ln), j = h13(id);
      m = normalize(m + (j - 0.5) * 0.05);
      vec3 e = w - (2.0 * dot(m, l) * m - l), te = vec3(cos(ln), 0.0, -sin(ln));
      vec2 q = vec2(dot(e, te), dot(e, cross(m, te)));
      bool gold = st.a > 0.5;
      float lit = beamOn(u_bm[i], m.xy); // это зеркальце — под лучом?
      if (lit <= 0.0) continue;
      float size = (0.080 / dist + 0.009) * (gold ? 1.7 : 1.0), v;
      if (st.r > 0.75) v = patchAt(q, size);
      else { // расколотое: пятно рассыпалось на три
        float g = j.x * TAU;
        v = 0.0;
        for (int c = 0; c < 3; c++) { float b = g + float(c) * 2.1; v += patchAt(q - size * 1.15 * vec2(cos(b), sin(b)), size * (0.42 + 0.2 * j.y)); }
      }
      vec3 hue = u_c[i]; float top = max(hue.r, max(hue.g, hue.b));
      if (u_rain > 0.0) hue = mix(hue, top * (0.55 + 0.45 * cos(TAU * (j.z + 0.22 * q.x / size + vec3(0.0, 0.67, 0.33)))), u_rain); // у каждого пятна свой цвет, и от края к краю он переливается
      sum += (gold ? vec3(1.9, 1.15, 0.28) * top : hue) * v * lit * smoothstep(0.1, 1.1, hl) * (1.0 + 1.4 * st.g);
    }
    a = u_bend * (1.0 - exp(-max(r - 140.0, 0.0) / 240.0));
    w.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * w.xy;
    float in1 = textureLod(u_lm, vec2(fract(atan(w.x, w.z) / TAU), 0.5 - asin(clamp(w.y, -1.0, 1.0)) / PI), 0.0).r * 2.0;
    if (in1 > 0.004) in1 *= (1.0 - 0.95 * shadeAt(w * u_ball, 1.2)) * (1.0 + 6.5 / (3.0 + dist)); // тени самих шестерён: шар повернулся — и они поплыли по залу
    o = vec4(sum + u_lc * in1 / (1.0 + 0.45 * in1), 1.0);
  }`;

  // Лучи от зеркал к пятнам видны в сыром воздухе: пятна тянутся к шару. Три прохода по четыре шага, каждый длиннее прошлого вчетверо, —
  // то же, что 64 шага за один. u_k: шаг, px поля; последний ли проход
  const FS_RAYS = `#version 300 es
  precision highp float;
  in vec2 v_uv; out vec4 o;
  uniform sampler2D u_s, u_lm; uniform vec4 u_v; uniform vec2 u_k; uniform vec3 u_lc; uniform vec2 u_mid; uniform float u_t, u_bend, u_haze, u_lean;
  const float PI = 3.14159265, TAU = 6.2831853;
  float hh(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float hn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }
  // Свет лампы в сыром воздухе. Вдоль взгляда он складывается ровно по углам: каждое направление от середины шара весит одинаково,
  // а всё вместе слабеет как 1/r
  vec3 shafts(vec2 d, float r) {
    float b = u_bend * (1.0 - exp(-max(r - 140.0, 0.0) / 240.0)) - u_lean, s = 0.0;
    vec2 n = mat2(cos(b), -sin(b), sin(b), cos(b)) * d / max(r, 1.0);
    for (int i = 0; i < 12; i++) {
      float a = (float(i) + 0.5) / 12.0 * 2.7 - 1.35, c = cos(a); vec3 w = vec3(n.x * c, -n.y * c, sin(a));
      s += textureLod(u_lm, vec2(fract(atan(w.x, w.z) / TAU), 0.5 - asin(clamp(w.y, -1.0, 1.0)) / PI), 0.0).g * 2.0;
    }
    float th = atan(d.y, d.x), dust = 0.55 + 1.6 * hn(vec2(r * 0.012 - u_t * 0.10, th * 2.2 + 9.0)) * hn(vec2(r * 0.030 - u_t * 0.16, th * 6.0 + 3.0));
    s *= dust * u_haze / 12.0 * (150.0 / max(r, 120.0)) * smoothstep(620.0, 170.0, r);
    return u_lc * s / (1.0 + 1.3 * s); // у самого шара — ярко, но не добела
  }
  void main() {
    vec2 p = vec2(v_uv.x * 720.0, u_v.x + (1.0 - v_uv.y) * u_v.y), d = p - u_mid;
    float r = length(d);
    vec2 n = d / max(r, 1.0);
    vec3 s = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      vec2 q = p + n * u_k.x * float(i), u = vec2(q.x / 720.0, 1.0 - (q.y - u_v.x) / u_v.y), e = min(u, 1.0 - u);
      s += texture(u_s, u).rgb * step(0.0, min(e.x, e.y));
    }
    s *= 0.25;
    if (u_k.y > 0.5) s *= smoothstep(640.0, 260.0, r) * smoothstep(100.0, 175.0, r) * 0.34;
    if (u_k.y > 0.5) s += shafts(d, r);
    o = vec4(s, 1.0);
  }`;

  // ---------- Шар ----------
  const VS_QUAD = `#version 300 es
  layout(location=0) in vec2 a_p;
  uniform vec4 u_view, u_at; out vec2 v_q; // u_at: середина (px поля), полуширина, полувысота
  void main() { v_q = a_p; vec2 p = u_at.xy + vec2(a_p.x, -a_p.y) * u_at.zw; gl_Position = vec4(p * u_view.xy + u_view.zw, 0.0, 1.0); }`;
  // Отражение: луч из точки pt по r — в стены зала; передняя половина зала не снята, вместо неё — задняя, как в зеркале
  const ROOM = `
  uniform int u_n; uniform vec3 u_l[${LAMPS}]; uniform vec3 u_c[${LAMPS}]; uniform vec4 u_bm[${LAMPS}];
  uniform int u_nb; uniform vec4 u_b[${BALLS}]; uniform vec3 u_bc[${BALLS}];
  vec3 room(vec3 pt, vec3 r, float lod) {
    vec3 inv = 1.0 / (abs(r) + 1e-4), far = vec3(r.x > 0.0 ? 3.9 - pt.x : 3.9 + pt.x, r.y > 0.0 ? 2.5 - pt.y : 10.4 + pt.y, r.z > 0.0 ? 7.6 - pt.z : 7.6 + pt.z) * inv;
    vec3 h = pt + r * min(far.x, min(far.y, far.z));
    h.z = -abs(h.z);
    float wet;
    vec3 c = hall(toField(h), lod, vec3(0.0), wet);
    if (r.y < 0.0) c *= 0.8;
    return c;
  }
  // Вспышки: зеркало поймало прожектор или мяч
  vec3 glints(vec3 pt, vec3 r, float wide) {
    vec3 s = vec3(0.0);
    for (int i = 0; i < u_n; i++) { float d = dot(r, u_l[i]); s += u_c[i] * beamOn(u_bm[i], pt.xy / RB) * (smoothstep(1.0 - 0.012 * wide, 1.0 - 0.002 * wide, d) * 2.6 + 0.10 * pow(max(d, 0.0), 14.0)); }
    for (int i = 0; i < u_nb; i++) { vec3 q = u_b[i].xyz - pt; float m = dot(q, r); if (m > 0.0) { float d2 = dot(q, q) - m * m; s += u_bc[i] * (exp(-d2 * 60.0) * 2.0 + exp(-d2 * 5.0) * 0.28) * u_b[i].w; } }
    return s;
  }`;
  const FS_BALL = `#version 300 es
  precision highp float;
  in vec2 v_q; out vec4 o;
  uniform sampler2D u_st, u_lm; uniform float u_phi, u_px; uniform vec2 u_lean; uniform vec3 u_lc, u_mo; // u_lean — косинус и синус наклона; u_px — точек экрана в радиусе
  ${LIB}${HALL}${ROOM}
  ${W.LOOK}${W.SHADE}
  // Лучи из дыр, что смотрят на нас: висят в воздухе перед шаром
  vec3 front(vec2 q) {
    float r = length(q), a0 = acos(min(r, 1.0)), s = 0.0; vec2 n = q / max(r, 1e-3);
    for (int i = 0; i < 5; i++) { float a = mix(a0, 1.50, (float(i) + 0.5) / 5.0), c = cos(a); s += textureLod(u_lm, vec2(fract(atan(n.x * c, sin(a)) / TAU), 0.5 - asin(clamp(n.y * c, -1.0, 1.0)) / PI), 0.0).g * 2.0; }
    return u_lc * s / 5.0 * (1.50 - a0) / (r + 0.30) * 0.11;
  }
  void belts(vec3 n, out float bc, out float lc, out int b, out float cnt) {
    bc = (0.5 - asin(clamp(n.y, -1.0, 1.0)) / PI) * ${f1(BELTS)}; b = min(int(bc), ${BELTS - 1}); cnt = ROWN[b];
    lc = fract((atan(n.x, n.z) - u_phi) / TAU) * cnt;
  }
  // Задняя стенка изнутри, видна между колёсами: на неё светит лампа, по ней ползут их тени. В дыру видно зал
  vec4 behind(vec2 q) {
    vec3 d = vec3(q, -${f1(W.CAM)}); float a = dot(d, d), h = ${f1(W.CAM * W.CAM)}, t = (h + sqrt(max(h * h - a * (h - 1.0), 0.0))) / a; vec3 P = vec3(q * t, ${f1(W.CAM)} * (1.0 - t));
    float bc, lc, cnt; int b; belts(P, bc, lc, b, cnt);
    vec4 s = texelFetch(u_st, ivec2(int(lc), b), 0); vec2 f = fract(vec2(lc, bc)), e = min(f, 1.0 - f) * vec2(TAU / cnt * max(length(P.xz), 0.08), PI / ${f1(BELTS)}); float rib = (1.0 - smoothstep(0.010, 0.020, min(e.x, e.y))) * (s.r < 0.1 ? 1.0 - s.g : 1.0);
    if (s.r < 0.1 && s.b > 0.5 && rib <= 0.0) return vec4(0.0);
    P = vec3(P.x * cos(u_phi) - P.z * sin(u_phi), P.y, P.x * sin(u_phi) + P.z * cos(u_phi));
    float lit = 1.0 - 0.94 * shadeAt(P, 0.7);
    vec3 c = vec3(0.34, 0.20, 0.10) * u_warm * u_lk.x * (0.05 + 1.25 * lit) * (0.75 + 0.5 * h11(floor(lc) + 31.0 * float(b))) * (1.0 - 0.65 * rib) + 0.010 * u_mo;
    return vec4(c, s.r < 0.1 ? max(rib, 1.0 - s.b) : 1.0);
  }
  // Шар считается так, будто висит ровно, а отражения и механизм — как их видно: up — выпрямить, over — наклонить
  vec2 up(vec2 p) { return vec2(p.x * u_lean.x + p.y * u_lean.y, p.y * u_lean.x - p.x * u_lean.y); }
  vec3 over(vec3 p) { return vec3(p.x * u_lean.x - p.y * u_lean.y, p.y * u_lean.x + p.x * u_lean.y, p.z); }
  void main() {
    float rr = length(v_q), cov = clamp((1.0 - rr) * u_px + 0.5, 0.0, 1.0);
    if (cov <= 0.0) discard;
    vec2 qv = v_q * min(1.0, 0.9995 / max(rr, 1e-4)), q = up(qv);
    vec3 N = vec3(q, sqrt(max(1.0 - dot(q, q), 1e-4)));
    float bc, lc, cnt; int b;
    belts(N, bc, lc, b, cnt);
    vec4 st = texelFetch(u_st, ivec2(int(lc), b), 0);
    float px = 1.0 / (u_px * max(N.z, 0.10)), ca = max(cos(asin(clamp(N.y, -1.0, 1.0))), 0.08); // сколько радиан в точке экрана
    vec2 f = fract(vec2(lc, bc)), wide = vec2(TAU / cnt * ca, PI / ${f1(BELTS)});
    vec2 e = min(f, 1.0 - f) * wide;                                     // до края зеркала, рад
    float big = min(e.x, e.y);
    vec3 c; float al = 1.0;
    vec3 pt = N * RB, V = normalize(pt - vec3(0.0, 0.0, EYE));
    float cut = smoothstep(0.0, 1.0, st.b);
    // рёбра каркаса остаются и в дырах
    float rib = 1.0 - smoothstep(0.007 - px, 0.007 + px, big);
    bool glass = st.r > 0.1 || cut < 1.0; vec4 deep = vec4(0.0);
    if (!glass || cut > 0.0) { // механизм виден в дыру
      deep = mech(qv);
      if (deep.a < 0.995) { vec4 w = behind(q); w.rgb = tone(w.rgb) * w.a; deep = vec4(deep.rgb + w.rgb * (1.0 - deep.a), deep.a + w.a * (1.0 - deep.a)); }
      deep.rgb = (deep.rgb + haze(qv)) / max(deep.a, 0.02);
    }
    if (glass) {
      vec2 sf = fract(f * 2.0), se = min(sf, 1.0 - sf) * wide * 0.5;
      float bf = floor(bc * 2.0), lf = floor(lc * 2.0), id = bf * 57.0 + lf, n2 = cnt * 2.0;
      float ln = (lf + 0.5) / n2 * TAU + u_phi;
      vec3 m = normalize(mirror(PI * (0.5 - (bf + 0.5) / ${f1(BELTS * 2)}), ln) + (h13(id) - 0.5) * 0.05);
      float crackle = 0.0;
      if (st.r < 0.75) { // расколотое: осколки держатся, но каждый смотрит по-своему
        vec2 u = f * 3.2 + vec2(lc - f.x, bc - f.y) * 7.0, ci = floor(u), best = vec2(9.0);
        float d1 = 9.0, d2 = 9.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = ci + vec2(x, y), o2 = h13(dot(g, vec2(1.0, 91.7))).xy, v = g + o2 - u; float d = dot(v, v); if (d < d1) { d2 = d1; d1 = d; best = g; } else if (d < d2) d2 = d; }
        m = normalize(m + (h13(dot(best, vec2(3.1, 17.7))) - 0.5) * 0.30);
        crackle = 1.0 - smoothstep(0.02, 0.09 + px * 4.0, sqrt(d2) - sqrt(d1));
      }
      vec3 r = over(reflect(V, m)); pt = over(pt);
      c = room(pt, r, 1.5) * vec3(0.92, 0.96, 1.0) * 1.9 + vec3(0.010, 0.014, 0.020);
      c += glints(pt, r, 1.0);
      if (st.a > 0.5) c = c * vec3(1.25, 0.85, 0.32) + vec3(0.10, 0.06, 0.01);
      c *= 1.0 - 0.75 * crackle; c += crackle * vec3(0.05, 0.06, 0.07);
      c += (st.a > 0.2 && st.a < 0.5 ? vec3(1.5, 0.62, 0.20) : vec3(0.55, 0.75, 0.95)) * st.g * 0.8;     // под лучом от ракетки — раскалено
      c /= 1.0 + 0.75 * max(max(c.r, max(c.g, c.b)) - 0.75, 0.0);          // зайчик яркий, но не белое пятно: цвет в нём виден
      // швы: между зеркалами тёмная замазка, фаска ловит свет
      float seam = 1.0 - smoothstep(0.006 - px * 0.5, 0.012 + px, min(se.x, se.y)), low = min(1.0, 0.02 / px);
      c = mix(c, vec3(0.012, 0.014, 0.018), seam * 0.9 * low);
      c *= 1.0 - 0.5 * rib;
      c *= 0.62 + 0.38 * N.z;
      // сердце светит в трещины и по кромкам вокруг дыр
      c += u_warm * u_warm * u_lk.x * crackle * (0.55 + 0.45 * sin(id * 2.0 + u_lk.y * 1.7)) * (0.35 + 0.65 * N.z) * 1.5;
      if (cut > 0.0) { c = mix(c, deep.rgb, cut); al = mix(1.0, deep.a, cut); }
    } else {
      c = deep.rgb; al = deep.a; rib *= 1.0 - st.g; // скорлупа осыпается: рёбра уходят вслед за зеркалами
      float th = 0.028, wall = smoothstep(th + px, th * 0.4, e.y) * step(f.y, 0.5) + 0.6 * smoothstep(th + px, th * 0.4, e.x) * step(f.x, 0.5); wall *= 1.0 - st.g; // толщина стенки
      vec3 glow = u_warm * u_lk.x * (0.10 + 0.55 * (1.0 - N.z));             // кромку дыры лампа освещает изнутри
      c = mix(c, vec3(0.05, 0.055, 0.065) + 0.05 * u_csea + glow, clamp(wall, 0.0, 1.0) * 0.85);
      c = mix(c, vec3(0.055, 0.045, 0.032) * (0.4 + 0.6 * N.z) + 0.05 * u_c[0] * float(u_n > 0) + 0.35 * glow, rib * 0.95);
      al = max(al, max(rib, clamp(wall, 0.0, 1.0) * 0.85) * u_lk.z);
    }
    o = vec4(c + front(q), 1.0) * cov * al;
  }`;

  // ---------- Шкатулка без скорлупы ----------
  const FS_BOX = `#version 300 es
  precision highp float;
  in vec2 v_q; out vec4 o;
  uniform float u_show;
  ${W.LOOK}
  void main() {
    if (dot(v_q, v_q) > 1.0) discard;
    vec4 c = mech(v_q); float r = length(v_q), dusk = (1.0 - c.a) * 0.78 * smoothstep(0.70, 0.20, r / u_lk.w); // между колёсами — тёплая тьма, а не окно за шаром: на ней сердце и горит
    o = vec4(c.rgb + haze(v_q) * smoothstep(1.0, 0.8, r) + u_warm * vec3(0.16, 0.10, 0.10) * dusk * (0.4 + u_lk.x), c.a + dusk) * u_show;
  }`;

  // ---------- Вылетевшая шестерня ----------
  // Нарисована своим телом в четверти общей картинки (disco-works.js); в воде темнеет и синеет, ниже — видна сквозь толщу
  const FS_LOOSE = `#version 300 es
  precision highp float;
  in vec2 v_q; out vec4 o;
  uniform sampler2D u_a; uniform vec4 u_cell, u_k; // угол и сторона четверти; видимость, сколько над ней воды 0…1
  uniform vec3 u_deep;
  void main() {
    vec4 t = texture(u_a, u_cell.xy + (clamp(v_q, -0.99, 0.99) * 0.5 + 0.5) * u_cell.zw); vec3 c = t.rgb / max(t.a, 1e-3); c = pow(c * c * 4.0, vec3(0.80)) * 1.75; float top = max(c.r, max(c.g, c.b)); c *= 1.0 / (1.0 + 0.45 * top); // в воздухе её видно: светлее, чем в тени колёс
    c = mix(c, c * vec3(0.22, 0.55, 0.62) + u_deep * 0.5, u_k.y);
    o = vec4(c, 1.0) * t.a * u_k.x;
  }`;

  // ---------- Летящие зеркала ----------
  const VS_FLY = `#version 300 es
  layout(location=0) in vec4 a_p; layout(location=1) in vec4 a_n; layout(location=2) in vec4 a_e; // место и место на осколке; нормаль и форма; накал, золото, прозрачность, z
  uniform vec4 u_view; out vec4 v_u; flat out vec4 v_n; out vec4 v_e; out vec2 v_p;
  void main() { v_u = a_p; v_n = a_n; v_e = a_e; v_p = a_p.xy; gl_Position = vec4(a_p.xy * u_view.xy + u_view.zw, 0.0, 1.0); }`;
  const FS_FLY = `#version 300 es
  precision highp float;
  in vec4 v_u; flat in vec4 v_n; in vec4 v_e; in vec2 v_p; out vec4 o;
  ${LIB}${HALL}${ROOM}
  void main() {
    vec2 q = v_u.zw;
    float d = max(abs(q.x), abs(q.y));
    if (v_n.w > 0.0) { for (int i = 0; i < 3; i++) { float a = v_n.w * 40.0 + float(i) * 2.2; d = max(d, dot(q, vec2(cos(a), sin(a))) * (1.25 + 0.5 * h11(v_n.w * 9.0 + float(i)))); } } // осколок: угол отбит
    float aa = max(fwidth(q.x), fwidth(q.y)), cov = 1.0 - smoothstep(1.0 - aa * 1.5, 1.0, d);
    if (cov <= 0.0) discard;
    vec3 pt = vec3((v_p.x - C.x) / ${f1(UNIT)}, (C.y - v_p.y) / ${f1(UNIT)}, v_e.w), n = normalize(v_n.xyz);
    if (n.z < 0.0) n = -n;
    vec3 r = reflect(normalize(pt - vec3(0.0, 0.0, EYE)), n);
    vec3 c = room(pt, r, 2.0) * 2.0 + vec3(0.05, 0.065, 0.08) + glints(pt, r, 1.6) + u_cball * v_e.x * 0.22 * (0.4 + 0.6 * abs(dot(n, normalize(vec3(-pt.xy, 0.8)))));
    if (v_e.y > 0.5) c = c * vec3(1.2, 0.8, 0.3) + vec3(0.16, 0.10, 0.02);
    c += (0.35 + 0.65 * (1.0 - d)) * v_e.x * mix(vec3(1.0, 0.32, 0.08), vec3(1.0, 0.75, 0.4), v_e.x) * 0.9;
    c *= 1.0 - 0.55 * smoothstep(0.80, 0.98, d);
    o = vec4(c, 1.0) * cov * v_e.z;
  }`;

  // ---------- Гости ----------
  const VS_GUEST = `#version 300 es
  layout(location=0) in vec2 a_p;
  uniform vec4 u_view, u_at, u_box; uniform vec3 u_put; out vec2 v_u, v_f; // u_at: x, y (px поля), масштаб, наклон; u_box: кадр в мерках гостя; u_put: 1 — отражение в воде, её уровень, −1 — смотрит в другую сторону
  void main() {
    v_u = vec2(a_p.x, -a_p.y) * 0.5 + 0.5;
    vec2 q = vec2(mix(u_box.x, u_box.y, v_u.x) * u_put.z, mix(u_box.z, u_box.w, v_u.y)) * u_at.z;
    float c = cos(u_at.w), s = sin(u_at.w);
    v_f = u_at.xy + vec2(q.x * c - q.y * s, q.x * s + q.y * c);
    vec2 p = v_f;
    if (u_put.x > 0.5) p.y = u_put.y + (u_put.y - p.y) * 0.85;
    gl_Position = vec4(p * u_view.xy + u_view.zw, 0.0, 1.0);
  }`;
  // Призрака видно там, где на него упало пятно со стены: краски у него нет, только форма. Живых освещает зал и шар
  const FS_GUEST = `#version 300 es
  precision highp float;
  in vec2 v_u, v_f; out vec4 o;
  uniform sampler2D u_a, u_b, u_hs, u_hr; uniform vec4 u_hv, u_fr, u_fs, u_k; uniform vec3 u_put, u_csea, u_clamp, u_cball; // u_fr: углы двух кадров на листе; u_fs: размер кадра, доля второго, 1 — призрак; u_k: видно, светится, сколько света от шара, яркость
  vec4 one(sampler2D t, vec2 u) { vec4 a = texture(t, u_fr.xy + u * u_fs.xy), b = texture(t, u_fr.zw + u * u_fs.xy); a.rgb *= a.a; b.rgb *= b.a; return mix(a, b, u_fs.z); }
  vec3 two(vec2 u) { return mix(texture(u_b, u_fr.xy + u * u_fs.xy), texture(u_b, u_fr.zw + u * u_fs.xy), u_fs.z).rgb; }
  vec3 spot(vec2 p) { vec2 u = vec2(p.x / 720.0, 1.0 - (p.y - u_hv.x) / u_hv.y); return textureLod(u_hs, u, 0.0).rgb + textureLod(u_hr, u, 0.0).rgb * 2.5; } // пятно и дымка вокруг него
  void main() {
    float t = u_hv.z, over = u_put.y > 0.0 ? u_put.y - v_f.y : 1e3, image = u_put.x;
    vec2 u = v_u;
    u.x += image * 0.010 * sin(v_f.y * 0.42 + t * 2.3) * min(1.0, over / 30.0);
    u = clamp(u, 0.004, 0.996);
    vec4 a = one(u_a, u);
    a.rgb /= max(a.a, 1e-3);
    vec3 l = (spot(v_f) * 2.0 + spot(v_f + vec2(11.0, 5.0)) + spot(v_f + vec2(-11.0, -5.0)) + spot(v_f + vec2(5.0, -11.0)) + spot(v_f + vec2(-5.0, 11.0))) / 6.0, c;
    float al = a.a;
    if (u_fs.w > 0.5) {
      float amb = a.r * a.r, top = a.b * a.b, edge = a.g * a.g, m = 0.7 + 0.3 * sin(v_f.y * 0.05 - t * 1.4 + 1.7 * sin(v_f.x * 0.04 + t * 0.7));
      vec3 cold = vec3(0.30, 0.72, 0.85);
      float see = min(1.0, max(l.r, max(l.g, l.b)) * 0.8), feet = 1.0 - 0.75 * smoothstep(0.74, 0.99, v_u.y);
      c = l * (1.0 * amb + 3.4 * top) + cold * (0.24 * amb + 0.60 * top + 1.6 * edge * m) + u_k.y * (cold * (0.22 * amb + 0.5 * edge) + vec3(0.65, 0.85, 0.9) * 0.42 * top);
      c /= 1.0 + 0.80 * max(c.r, max(c.g, c.b));   // складки платья видны и в самом ярком пятне
      al *= feet * (0.30 + 0.55 * see + 0.25 * u_k.y);
      c *= a.a * feet;
    } else {
      vec3 b = two(u); float lamp = 2.0 * (1.0 - texture(u_b, u_fr.xy + u * u_fs.xy).a);
      c = a.rgb * a.rgb * (u_csea * 1.9 + u_clamp * 0.60 + 0.24) + b * b * (u_cball * 2.4 + l * 1.1 + vec3(1.25, 1.0, 1.1) * u_k.z);
      c = mix(c, a.rgb * a.rgb * vec3(1.6, 1.15, 0.7), clamp(lamp, 0.0, 1.0)) * al * u_k.w;
    }
    float line = over + 1.6 * sin(v_f.x * 0.11 + t * 2.4) + 0.9 * sin(v_f.x * 0.27 - t * 3.1);
    float k = u_k.x * smoothstep(-1.2, 1.2, line);
    if (u_fs.w < 0.5) c *= 0.55 + 0.45 * smoothstep(0.0, 16.0, line);             // у воды мокро и темно
    if (image > 0.5) { k *= 0.34 * exp(-max(over, 0.0) / 75.0); c *= vec3(0.6, 0.9, 1.0); }
    o = vec4(c, min(al, 1.0)) * k;
  }`;

  // Луч ракетки-зеркала: полоса света между двумя отрезками, края тают, внутри ходят струи. u_seg — откуда и куда, u_wid — полуширины и яркости концов
  const VS_RAY = `#version 300 es
  layout(location=0) in vec2 a_p;
  uniform vec4 u_view, u_seg, u_wid; out vec3 v_r;
  void main() {
    float t = a_p.y * 0.5 + 0.5, w = mix(u_wid.x, u_wid.y, t);
    vec2 d = normalize(u_seg.zw - u_seg.xy), p = mix(u_seg.xy, u_seg.zw, t) + vec2(-d.y, d.x) * a_p.x * w;
    v_r = vec3(a_p.x * w, w, t); gl_Position = vec4(p * u_view.xy + u_view.zw, 0.0, 1.0);
  }`;
  const FS_RAY = `#version 300 es
  precision highp float;
  in vec3 v_r; out vec4 o; uniform vec4 u_wid; uniform vec4 u_c;
  void main() {
    float a = v_r.x / v_r.y, k = 1.0 - a * a, t = u_c.w;
    k *= k * mix(u_wid.z, u_wid.w, v_r.z) * smoothstep(0.0, 0.03, v_r.z) * smoothstep(1.0, 0.985, v_r.z);
    k *= 1.0 + 0.18 * sin(a * 5.0 + t * 1.1) + 0.13 * sin(a * 11.0 - t * 1.9 + v_r.z * 3.0) + 0.10 * sin(v_r.z * 26.0 - t * 2.7 + a * 3.0);
    o = vec4(u_c.rgb * k, 0.0);
  }`;

  const VS_FULL2 = VS_QUAD; // шар, шкатулка и ключ рисуются четырёхугольником
  // Глубина лежит в двух каналах без потерь: старший байт и младший. Мельчает в две стороны, поэтому разворачиваем один раз
  const FS_DEPTH = `#version 300 es
  precision highp float; uniform sampler2D u_d; out vec4 o;
  void main() { ivec2 n = textureSize(u_d, 0), p = ivec2(gl_FragCoord.xy); vec4 t = texelFetch(u_d, p, 0); o = vec4((t.r * 255.0 * 256.0 + t.g * 255.0) / 65535.0 * 3.0, 0.0, 0.0, 1.0); }`;

  let files = null;
  Q.fetch = () => files || (files = Promise.all(FILES.map(f => fetch(DIR + f).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.blob(); }))).catch(e => { files = null; throw e; }));
  const drawn = {}; // листы гостей: едут, когда гость в списке этой игры
  Q.guest = kind => drawn[kind] || (drawn[kind] = Promise.all(GUESTS[kind].files.map(f => fetch(DIR + f).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.blob(); }))));
  const pause = () => new Promise(r => { setTimeout(r, 20); });

  Q.painter = function (gl, program, make, full, VS_FULL, hdr, bgSource) {
    const pSpots = program(VS_FULL, FS_SPOTS, true), pRays = program(VS_FULL, FS_RAYS, true), pBall = program(VS_FULL2, FS_BALL, true), pFly = program(VS_FLY, FS_FLY, true), pBox = program(VS_FULL2, FS_BOX, true), pLoose = program(VS_FULL2, FS_LOOSE, true);
    const works = W.painter(gl, program, LIB, HALL, ROOM), pMap = program(VS_FULL, M.FS_MAP, true), pKey = program(VS_FULL2, M.FS_KEY(LIB, HALL, ROOM), true), pDepth = program(VS_FULL, FS_DEPTH, true), pBg = program(VS_FULL, bgSource, true), pGuest = program(VS_GUEST, FS_GUEST, true), pRay = program(VS_RAY, FS_RAY, true), all = [pBall, ...works.programs, pBg, pKey, pSpots, pRays, pFly, pBox, pLoose, pMap, pDepth, pGuest, pRay]; // долгие — первыми
    const A = { bg: pBg, state: new Uint8Array(ROUND * BELTS * 4) }, tex = {}, data = A.data = new Float32Array(MAX * FL);
    const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
    function texture(min, mag = min) {
      const t = gl.createTexture();
      bind(0, t);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, min], [gl.TEXTURE_MAG_FILTER, mag], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    }
    const blank = (w, h, filter, small) => { const t = texture(filter); if (hdr && !small) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); return t; };
    const fb = gl.createFramebuffer();
    const onto = (t, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); };
    // четырёхугольник −1…1 и буфер летящих
    const qVao = gl.createVertexArray(), qBuf = gl.createBuffer(), fVao = gl.createVertexArray(), fBuf = gl.createBuffer();
    gl.bindVertexArray(qVao); gl.bindBuffer(gl.ARRAY_BUFFER, qBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindVertexArray(fVao); gl.bindBuffer(gl.ARRAY_BUFFER, fBuf); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    for (const i of [0, 1, 2]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FL * 4, i * 16); }
    gl.bindVertexArray(null);
    async function picture(blob, filter, mip) {
      const img = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      if (gl.isContextLost()) throw new Error('context');
      const t = texture(mip ? gl.LINEAR_MIPMAP_LINEAR : filter, filter);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
      if (mip) gl.generateMipmap(gl.TEXTURE_2D);
      const s = [img.width, img.height];
      img.close();
      return [t, s];
    }
    // Программы — отдельно и заранее, пока выбирают уровень; now — уже ждут. share — сколько готово из всего, 0…1
    let sent = 0;
    A.fetch = Q.fetch;
    A.build = now => make(all, now);
    A.share = () => 0.6 * make(all).share + 0.4 * sent;
    A.load = async () => {
      const programs = A.build(true), f = await Q.fetch();
      await programs;
      tex.paint = (await picture(f[0], gl.LINEAR, true))[0]; sent = 0.25; await pause();
      tex.light = (await picture(f[1], gl.LINEAR, true))[0]; sent = 0.5; await pause();
      const [d, [w, h]] = await picture(f[2], gl.NEAREST);
      tex.z = hdr ? blank(w, h, gl.LINEAR) : d;
      if (hdr) { onto(tex.z, w, h); gl.useProgram(pDepth.p); bind(0, d); gl.uniform1i(pDepth.u.u_d, 0); full(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteTexture(d); }
      tex.state = texture(gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, ROUND, BELTS, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      sent = 0.7; await pause();
      if (gl.isContextLost()) throw new Error('context');
      await works.init(pause);
      tex.map = blank(...M.MAP, gl.LINEAR, true); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      bind(0, null);
    };
    let sw = 0, sh = 0, rw = 0, rh = 0;
    // Цвета зала — одни для всех программ этого кадра
    function hallOf(u, e) {
      gl.uniform1i(u.u_hp, 6); gl.uniform1i(u.u_hl, 7); gl.uniform1i(u.u_hs, 12); gl.uniform1i(u.u_hr, 15);
      gl.uniform3fv(u.u_csea, e.sea); gl.uniform3fv(u.u_clamp, e.lamp); gl.uniform3fv(u.u_cball, e.ball);
      gl.uniform4f(u.u_hv, e.v0, e.v1 - e.v0, e.t, e.dawn);
      if (u.u_hlens) gl.uniform4fv(u.u_hlens, e.lens);
    }
    function lampsOf(u, e) { gl.uniform1i(u.u_n, e.n); if (e.n) { if (u.u_l) gl.uniform3fv(u.u_l, e.l); if (u.u_bm) gl.uniform4fv(u.u_bm, e.bm); gl.uniform3fv(u.u_c, e.c); } }
    function ballsOf(u, e) { gl.uniform1i(u.u_nb, e.nb); if (e.nb) { gl.uniform4fv(u.u_b, e.b); gl.uniform3fv(u.u_bc, e.bc); } }
    const hang = () => { bind(6, tex.paint); bind(7, tex.light); bind(12, tex.spots); bind(15, tex.rays); };
    // До начала кадра: таблица зеркал и пятна
    A.prepare = (e, w, h) => {
      bind(8, tex.state);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ROUND, BELTS, gl.RGBA, gl.UNSIGNED_BYTE, A.state);
      w = Math.max(8, Math.round(w / 3)); h = Math.max(8, Math.round(h / 3));
      if (w !== sw || h !== sh) { if (tex.spots) gl.deleteTexture(tex.spots); tex.spots = blank(sw = w, sh = h, gl.LINEAR);
        for (const k of ['rays', 'ray2']) if (tex[k]) gl.deleteTexture(tex[k]);
        rw = Math.max(8, w >> 1); rh = Math.max(8, h >> 1); tex.rays = blank(rw, rh, gl.LINEAR); tex.ray2 = blank(rw, rh, gl.LINEAR);
      }
      bind(12, null); bind(15, null); bind(10, null);
      const m = pMap.u; // куда светит лампа шкатулки
      onto(tex.map, ...M.MAP); gl.useProgram(pMap.p); bind(9, works.cogs); gl.uniform1i(m.u_cog, 9); gl.uniform1i(m.u_st, 8); gl.uniform1f(m.u_phi, e.phi); gl.uniform1f(m.u_run, e.wk.run); gl.uniform1ui(m.u_has, e.wk.has); gl.uniform1f(m.u_shell, e.wk.shell); gl.uniformMatrix3fv(m.u_ball, false, e.wk.plumb);
      if (e.lc[0] > 0) full(); else { gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
      onto(tex.spots, sw, sh); bind(10, tex.map); bind(11, works.cogs);
      const u = pSpots.u;
      gl.useProgram(pSpots.p);
      bind(9, tex.z);
      gl.uniform1i(u.u_z, 9); gl.uniform1i(u.u_cog, 11); gl.uniform1f(u.u_run, e.wk.run); gl.uniform1ui(u.u_has, e.wk.has); gl.uniformMatrix3fv(u.u_ball, false, e.wk.plumb); gl.uniform2fv(u.u_lean, e.lean); gl.uniform1i(u.u_st, 8); gl.uniform1i(u.u_lm, 10); gl.uniform3fv(u.u_lc, e.lc); gl.uniform1f(u.u_bend, e.bend);
      gl.uniform4f(u.u_v, e.v0, e.v1 - e.v0, e.warp[0], e.warp[1]); gl.uniform1f(u.u_phi, e.phi); gl.uniform1f(u.u_rain, e.rain); gl.uniform2fv(u.u_mid, e.mid);
      lampsOf(u, { n: e.n, l: e.lu, bm: e.bu, c: e.c });
      full();
      const v = pRays.u;
      gl.useProgram(pRays.p); gl.uniform1i(v.u_s, 9); gl.uniform4f(v.u_v, e.v0, e.v1 - e.v0, 0, 0); gl.uniform1i(v.u_lm, 10); gl.uniform3fv(v.u_lc, e.lc); gl.uniform1f(v.u_t, e.t); gl.uniform1f(v.u_bend, e.bend); gl.uniform1f(v.u_haze, e.haze); gl.uniform1f(v.u_lean, Math.atan2(e.lean[1], e.lean[0])); gl.uniform2fv(v.u_mid, e.mid);
      for (const [i, from, to] of [[0, tex.spots, tex.rays], [1, tex.rays, tex.ray2], [2, tex.ray2, tex.rays]]) { bind(9, from); onto(to, rw, rh); gl.uniform2f(v.u_k, 5.5 * 4 ** i, i === 2 ? 1 : 0); full(); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (e.wk.seen || e.wk.loose.length) { hang(); works.render(e, 2 * R * sw * 3 / 720, q => { hallOf(q, e); lampsOf(q, e); }); }
    };
    // Вылетевшие шестерни: view — экран, k(c) — видимость и глубина
    A.loose = (view, e, k) => {
      const u = pLoose.u, list = e.wk.loose.slice(-4);
      gl.useProgram(pLoose.p); gl.uniform4fv(u.u_view, view); bind(9, works.apart); gl.uniform1i(u.u_a, 9); gl.uniform3fv(u.u_deep, e.sea); gl.bindVertexArray(qVao);
      for (const [n, c] of list.entries()) { const s = works.seen(c), [show, deep] = k(c); gl.uniform4f(u.u_at, c.x, c.y, s, s); gl.uniform4f(u.u_cell, (n & 1) / 2, (n >> 1) / 2, 0.5, 0.5); gl.uniform4f(u.u_k, show, deep, 0, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
      gl.bindVertexArray(null);
    };
    A.hall = (u, e) => { hang(); hallOf(u, e); }; // для программы фона (renderer.js)
    A.draw = (mode, view, w, e, n) => {
      hang(); bind(8, tex.state);
      const q = mode === 'fly' ? pFly : mode === 'box' ? pBox : pBall, u = q.u;
      gl.useProgram(q.p);
      gl.uniform4fv(u.u_view, view);
      if (mode !== 'box') { hallOf(u, e); lampsOf(u, e); ballsOf(u, e); }
      if (mode === 'fly') {
        gl.bindVertexArray(fVao); gl.bindBuffer(gl.ARRAY_BUFFER, fBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * FL);
        gl.drawArrays(gl.TRIANGLES, 0, n);
      } else {
        bind(11, works.tex); gl.uniform1i(u.u_mech, 11); gl.uniform4f(u.u_lk, e.wk.lamp, e.t, e.wk.shell, e.wk.zoom); gl.uniform3fv(u.u_warm, e.wk.warm); gl.uniform4fv(u.u_in, e.inside);
        if (mode === 'box') { gl.uniform4f(u.u_at, X + e.dx, Y + e.dy, R, R); gl.uniform1f(u.u_show, e.show); }
        else { gl.uniform4f(u.u_at, X + e.dx, Y + e.dy, R + 1.5, R + 1.5); gl.uniform1i(u.u_st, 8); gl.uniform1f(u.u_phi, e.phi); gl.uniform2fv(u.u_lean, e.lean); gl.uniform1f(u.u_px, R * w / 720); bind(9, tex.map); gl.uniform1i(u.u_lm, 9); gl.uniform3fv(u.u_lc, e.lc); bind(10, works.cogs); gl.uniform1i(u.u_cog, 10); gl.uniform1f(u.u_run, e.wk.run); gl.uniform1ui(u.u_has, e.wk.has); gl.uniform3fv(u.u_mo, e.mo); }
        gl.bindVertexArray(qVao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      gl.bindVertexArray(null);
    };
    // Гости. o: x, y, s — где и какого размера, a — наклон, side; f — кадр (дробный: соседние перетекают), loop — кадров в круге; show, glow — видимость и накал; line — уровень воды, 0 — нет; image — отражение
    const met = {};
    A.invite = kind => {
      if (met[kind]) return;
      met[kind] = 1;
      Q.guest(kind).then(async f => { const t = []; for (const b of f) { t.push((await picture(b, gl.LINEAR, true))[0]); await pause(); } bind(0, null); met[kind] = t; }).catch(e => { console.warn('No guest:', kind, e.message); });
    };
    A.here = kind => Array.isArray(met[kind]);
    A.guest = (kind, view, e, o) => {
      const { cols, rows, box } = GUESTS[kind], t = met[kind], u = pGuest.u, f0 = Math.floor(o.f), f1 = o.loop ? (f0 + 1) % o.loop : f0;
      bind(9, t[0]); bind(10, t[1] || t[0]); bind(12, tex.spots); bind(15, tex.rays);
      gl.useProgram(pGuest.p); gl.uniform1i(u.u_hr, 15);
      gl.uniform4fv(u.u_view, view); gl.uniform1i(u.u_a, 9); gl.uniform1i(u.u_b, 10); gl.uniform1i(u.u_hs, 12);
      gl.uniform4f(u.u_at, o.x, o.y, o.s, o.a); gl.uniform4fv(u.u_box, box); gl.uniform3f(u.u_put, o.image ? 1 : 0, o.line, o.side);
      gl.uniform4f(u.u_hv, e.v0, e.v1 - e.v0, e.t, e.dawn); gl.uniform3fv(u.u_csea, e.sea); gl.uniform3fv(u.u_clamp, e.lamp); gl.uniform3fv(u.u_cball, e.ball);
      gl.uniform4f(u.u_fr, f0 % cols / cols, Math.floor(f0 / cols) / rows, f1 % cols / cols, Math.floor(f1 / cols) / rows);
      gl.uniform4f(u.u_fs, 1 / cols, 1 / rows, f1 === f0 ? 0 : o.f - f0, kind === 'ghosts' || kind === 'bow' ? 1 : 0); gl.uniform4f(u.u_k, o.show, o.glow || 0, e.on, kind === 'octo' ? 0.62 : 1);
      gl.bindVertexArray(qVao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null);
    };
    A.ray = (view, t, x0, y0, x1, y1, w0, w1, k0, k1, c) => {
      const u = pRay.u;
      gl.useProgram(pRay.p); gl.uniform4fv(u.u_view, view); gl.uniform4f(u.u_seg, x0, y0, x1, y1); gl.uniform4f(u.u_wid, w0, w1, k0, k1); gl.uniform4f(u.u_c, c[0], c[1], c[2], t);
      gl.bindVertexArray(qVao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null);
    };
    // Ключ: x, y — середина, s — px поля в мерке, m — как стоит: столбцы «оси ключа → к зрителю», k — видимость
    A.key = (view, w, e, x, y, s, m, k) => {
      const u = pKey.u, { W, H } = M.KEY;
      hang(); gl.useProgram(pKey.p); gl.uniform4fv(u.u_view, view); hallOf(u, e); lampsOf(u, e); ballsOf(u, e);
      gl.uniform4f(u.u_at, x, y, (W + H * Math.abs(m[3])) * s, (W + H * Math.abs(m[4])) * s); gl.uniform2f(u.u_k, s, k); gl.uniform1f(u.u_px, 720 / (w * s)); gl.uniformMatrix3fv(u.u_m, true, m);
      gl.bindVertexArray(qVao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null);
    };
    return A;
  };
})(window.AK);
