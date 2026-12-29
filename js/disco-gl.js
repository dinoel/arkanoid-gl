'use strict';
// Видеокарта «Последнего танца» (правила — disco.js, что где стоит — disco-draw.js): зеркальный шар, его пятна на стенах, чёрная дыра
// и летящие зеркала.
//
// Пятна — честные отражения, но лучи никто не ищет. Для точки стены и прожектора известно, как должно быть повёрнуто зеркало, чтобы
// свет из него попал сюда: ровно посередине между ними. Шар повёрнут на φ — значит, известно и какое это зеркало. Если его
// собственный наклон близок к нужному, здесь пятно. Одна формула на прожектор — и пятна сами плывут, гаснут вместе с
// выбитым зеркалом, дробятся с расколотым и гнутся на колоннах. Считаются в треть размера экрана: у зайчика мягкий край.
//
// Зал снят заранее (tools/disco): краска, три света по отдельности и глубина. Третий свет — от точки на месте шара — и есть то, на что
// умножаются пятна, поэтому на лепнине у них настоящие тени. Сам зал рисует renderer.js (FS_BG, вариант HALL) функцией hall() отсюда.
(function (AK) {
  const D = AK.Disco, { X, Y, R, BELTS, ROUND, ROWS } = D;
  const EYE = 16, UNIT = 100, BOX = [-20, -140, 760, 1740]; // tools/disco/hall.py: расстояние до глаза, px в единице, что снято (x, y, ширина, высота)
  const LAMPS = 8, BALLS = 3, FL = 12, MAX = 6 * 420;
  const DIR = 'art/disco/', FILES = ['paint.webp', 'light.webp', 'depth.png'];
  // Гости (tools/disco/guests.py): листы, кадров в ряд и рядов, кадр в мерках гостя — слева, справа, верх, низ
  const GUESTS = {
    ghosts: { files: ['ghosts.webp'], cols: 6, rows: 4, box: [-80, 80, -90, 84] },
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
  uniform vec4 u_hlens; // дыра гнёт то, что за ней: x, y, квадрат радиуса кольца Эйнштейна, 0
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
  vec3 spotsAt(vec2 p) { return texture(u_hs, vec2(p.x / 720.0, 1.0 - (p.y - u_hv.x) / u_hv.y)).rgb; }
  // Цвет сухого зала в точке снимка p (px поля). add — свет игры, который тоже падает на стены; wet — здесь вода
  vec3 hall(vec2 p, float lod, vec3 add, out float wet) {
    vec2 uv = huv(p);
    vec4 a = textureLod(u_hp, uv, lod), l = textureLod(u_hl, uv, lod);
    wet = 1.0 - l.a;
    vec3 c = a.rgb * a.rgb * (u_csea * l.r * l.r + u_clamp * l.g * l.g + u_cball * l.b * l.b + spotsAt(p) * l.b + add);
    if (a.a < 0.995) c = mix(outside(p) + spotsAt(p) * 0.06, c, a.a);
    return c + texture(u_hr, vec2(p.x / 720.0, 1.0 - (p.y - u_hv.x) / u_hv.y)).rgb * wetness(l.a);
  }`;
  Q.LIB = LIB; Q.HALL = HALL;

  // ---------- Пятна ----------
  const FS_SPOTS = `#version 300 es
  precision highp float;
  in vec2 v_uv; out vec4 o;
  uniform sampler2D u_z, u_st; uniform vec4 u_v; uniform float u_phi, u_rain; // u_v: верх холста, высота (px поля), стянуто к шару, закручено; u_rain — радуга от люстры
  uniform int u_n; uniform vec3 u_l[${LAMPS}]; uniform vec3 u_c[${LAMPS}]; uniform vec4 u_bm[${LAMPS}];
  ${LIB}
  float patchAt(vec2 q, float s) { vec2 d = max(abs(q) - s * 0.62, 0.0); return 1.0 - smoothstep(0.0, s * 0.5, length(d)); }
  void main() {
    vec2 p = vec2(v_uv.x * 720.0, u_v.x + (1.0 - v_uv.y) * u_v.y), d = p - C;
    float r = length(d), k = exp(-r / 300.0), a = u_v.w * k;
    d = mat2(cos(a), sin(a), -sin(a), cos(a)) * d * (1.0 + u_v.z * k);
    float s = texture(u_z, (C + d - vec2(${f1(BOX[0])}, ${f1(BOX[1])})) / vec2(${f1(BOX[2])}, ${f1(BOX[3])})).r;
    vec3 P = vec3(d.x / ${f1(UNIT)} * s, -d.y / ${f1(UNIT)} * s, EYE - EYE * s);
    float dist = max(length(P), 0.5);
    vec3 w = P / dist, sum = vec3(0.0);
    for (int i = 0; i < ${LAMPS}; i++) {
      if (i >= u_n) break;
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
    o = vec4(sum, 1.0);
  }`;

  // Лучи от зеркал к пятнам видны в сыром воздухе: пятна тянутся к шару. Три прохода по четыре шага, каждый длиннее прошлого вчетверо, —
  // то же, что 64 шага за один. u_k: шаг, px поля; последний ли проход
  const FS_RAYS = `#version 300 es
  precision highp float;
  in vec2 v_uv; out vec4 o;
  uniform sampler2D u_s; uniform vec4 u_v; uniform vec2 u_k;
  const vec2 C = vec2(${f1(X)}, ${f1(Y)});
  void main() {
    vec2 p = vec2(v_uv.x * 720.0, u_v.x + (1.0 - v_uv.y) * u_v.y), d = p - C;
    float r = length(d);
    vec2 n = d / max(r, 1.0);
    vec3 s = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      vec2 q = p + n * u_k.x * float(i), u = vec2(q.x / 720.0, 1.0 - (q.y - u_v.x) / u_v.y), e = min(u, 1.0 - u);
      s += texture(u_s, u).rgb * step(0.0, min(e.x, e.y));
    }
    s *= 0.25;
    if (u_k.y > 0.5) s *= smoothstep(640.0, 260.0, r) * smoothstep(100.0, 175.0, r) * 0.34;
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
    for (int i = 0; i < ${LAMPS}; i++) { if (i >= u_n) break; float d = dot(r, u_l[i]); s += u_c[i] * beamOn(u_bm[i], pt.xy / RB) * (smoothstep(1.0 - 0.012 * wide, 1.0 - 0.002 * wide, d) * 2.6 + 0.10 * pow(max(d, 0.0), 14.0)); }
    for (int i = 0; i < ${BALLS}; i++) { if (i >= u_nb) break; vec3 q = u_b[i].xyz - pt; float m = dot(q, r); if (m > 0.0) { float d2 = dot(q, q) - m * m; s += u_bc[i] * (exp(-d2 * 60.0) * 2.0 + exp(-d2 * 5.0) * 0.28) * u_b[i].w; } }
    return s;
  }`;
  const FS_BALL = `#version 300 es
  precision highp float;
  in vec2 v_q; out vec4 o;
  uniform sampler2D u_st; uniform float u_phi, u_px; uniform vec4 u_core, u_in; // u_px — точек экрана в радиусе; u_core: радиус дыры (доля шара), свечение, вдох, время; u_in: мяч внутри (x, y, сила)
  ${LIB}${HALL}${ROOM}
  void belts(vec3 n, out float bc, out float lc, out int b, out float cnt) {
    bc = (0.5 - asin(clamp(n.y, -1.0, 1.0)) / PI) * ${f1(BELTS)}; b = min(int(bc), ${BELTS - 1}); cnt = ROWN[b];
    lc = fract((atan(n.x, n.z) - u_phi) / TAU) * cnt;
  }
  // Сквозь дыру: пустой шар, в нём чёрная дыра. Луч мимо неё гнётся и упирается в изнанку дальних зеркал — или через дыру в них выходит в зал
  vec3 inside(vec2 q) {
    float b = length(q), sh = u_core.x, x = b / sh;
    vec2 dir = q / max(b, 1e-3);
    float ring = exp(-pow((x - 1.10) / 0.10, 2.0)) * 1.5 + exp(-pow((x - 1.32) / 0.26, 2.0)) * 0.36 + 0.10 / (1.0 + x * x);
    float a = atan(q.y, q.x), sw = 0.72 + 0.28 * sin(a * 2.0 - u_core.w * 2.2 + 5.0 / max(x, 0.6));
    vec3 hot = mix(vec3(0.55, 0.75, 1.0), vec3(1.0, 0.62, 0.30), 0.5 + 0.5 * sin(a - u_core.w * 0.7));
    vec3 c = hot * ring * sw * u_core.y;
    if (x > 1.0) {
      float bend = 0.62 * sh / b * (1.0 + 0.6 * u_core.z), th = asin(min(b, 1.0)) - bend;
      vec3 n = vec3(dir * sin(th), -cos(th));
      float bc, lc, cnt; int belt;
      belts(n, bc, lc, belt, cnt);
      vec4 st = texelFetch(u_st, ivec2(int(lc), belt), 0);
      vec2 f = min(fract(vec2(lc, bc)), 1.0 - fract(vec2(lc, bc)));
      float edge = smoothstep(0.0, 0.10, min(f.x, f.y));
      float fade = smoothstep(1.0, 1.5, x);
      if (st.r < 0.1) { float wet; c += hall(C + vec2(n.x, -n.y) * ${f1(R)} * 1.35 + vec2(-dir.x, dir.y) * bend * 420.0, 1.0, vec3(0.0), wet) * edge * fade * 0.85; }
      else c += (vec3(0.018, 0.022, 0.030) + hot * 0.15 * u_core.y / (0.3 + b)) * (0.35 + 0.65 * edge) * fade * (0.7 + 0.6 * h11(float(belt) * 31.0 + floor(lc)));
    }
    vec2 g = q - u_in.xy;
    c += vec3(1.0, 0.82, 0.55) * u_in.z * (exp(-dot(g, g) * 220.0) * 3.0 + exp(-dot(g, g) * 9.0) * 0.55) * smoothstep(0.8, 1.1, x);
    return c;
  }
  void main() {
    float rr = length(v_q), cov = clamp((1.0 - rr) * u_px + 0.5, 0.0, 1.0);
    if (cov <= 0.0) discard;
    vec2 q = v_q * min(1.0, 0.9995 / max(rr, 1e-4));
    vec3 N = vec3(q, sqrt(max(1.0 - dot(q, q), 1e-4)));
    float bc, lc, cnt; int b;
    belts(N, bc, lc, b, cnt);
    vec4 st = texelFetch(u_st, ivec2(int(lc), b), 0);
    float px = 1.0 / (u_px * max(N.z, 0.10)), ca = max(cos(asin(clamp(N.y, -1.0, 1.0))), 0.08); // сколько радиан в точке экрана
    vec2 f = fract(vec2(lc, bc)), wide = vec2(TAU / cnt * ca, PI / ${f1(BELTS)});
    vec2 e = min(f, 1.0 - f) * wide;                                     // до края зеркала, рад
    float big = min(e.x, e.y);
    vec3 c;
    vec3 pt = N * RB, V = normalize(pt - vec3(0.0, 0.0, EYE));
    float cut = smoothstep(0.0, 1.0, st.b);
    // рёбра каркаса остаются и в дырах
    float rib = 1.0 - smoothstep(0.010 - px, 0.010 + px, big);
    if (st.r > 0.1 || cut < 1.0) {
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
      vec3 r = reflect(V, m);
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
      if (cut > 0.0) c = mix(c, inside(q), cut);
    } else {
      c = inside(q);
      float th = 0.028, wall = smoothstep(th + px, th * 0.4, e.y) * step(f.y, 0.5) + 0.6 * smoothstep(th + px, th * 0.4, e.x) * step(f.x, 0.5); // толщина стенки
      c = mix(c, vec3(0.05, 0.055, 0.065) + 0.05 * u_csea, clamp(wall, 0.0, 1.0) * 0.8);
      c = mix(c, vec3(0.10, 0.085, 0.06) * (0.4 + 0.6 * N.z) + 0.10 * u_c[0] * float(u_n > 0), rib * 0.95);
    }
    o = vec4(c, 1.0) * cov;
  }`;

  // ---------- Чёрная дыра ----------
  // Куда уходит луч, прошедший мимо дыры, считается один раз: путь света в искривлённом пространстве, шаг за шагом (Шварцшильд), и где он
  // пересёк диск — место на нём, первый раз и второй. Дальше каждый кадр — только взять готовое.
  const LW = 640, LH = 400, SPAN = 13.5; // точек; полуширина картинки в радиусах дыры
  const FS_LENS = `#version 300 es
  precision highp float;
  in vec2 v_uv; out vec4 o;
  void main() {
    vec2 s = (v_uv * 2.0 - 1.0) * vec2(${f1(SPAN)}, ${f1(SPAN * LH / LW)});
    float tilt = 0.20, roll = -0.14;                     // диск почти с ребра и чуть накренён
    s = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * s;
    vec3 n = vec3(0.0, cos(tilt), sin(tilt)), ax = vec3(1.0, 0.0, 0.0), az = cross(ax, n);
    vec3 x = vec3(s, 30.0), v = vec3(0.0, 0.0, -1.0), L = cross(x, v);
    float h2 = dot(L, L), side = dot(x, n);
    vec4 hit = vec4(0.0);
    int k = 0;
    for (int i = 0; i < 420; i++) {
      float r2 = dot(x, x), r = sqrt(r2);
      if (r < 1.02 || (x.z < -30.0)) break;
      float dt = clamp(r * 0.07, 0.02, 1.2);
      v += -1.5 * h2 * x / (r2 * r2 * r) * dt;
      vec3 y = x + v * dt;
      float now = dot(y, n);
      if (now * side < 0.0) {
        vec3 c = mix(x, y, side / (side - now));
        float q = length(c); vec2 a = vec2(dot(c, ax), dot(c, az));
        if (q > 2.4 && q < 13.0) { if (k == 0) hit.xy = a; else if (k == 1) hit.zw = a; k++; if (k > 1) break; }
      }
      x = y; side = now;
    }
    o = hit;
  }`;
  const FS_HOLE = `#version 300 es
  precision highp float;
  in vec2 v_q; out vec4 o;
  uniform sampler2D u_m; uniform vec4 u_t; uniform vec3 u_g; // u_t: время, накал 0…1, сила, сколько стянулось; u_g: струя, 0, 0
  uniform int u_n; uniform vec3 u_c[${LAMPS}];
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p, float w) { // шум, замкнутый по x через w клеток
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    float x0 = mod(i.x, w), x1 = mod(i.x + 1.0, w);
    return mix(mix(h21(vec2(x0, i.y)), h21(vec2(x1, i.y)), f.x), mix(h21(vec2(x0, i.y + 1.0)), h21(vec2(x1, i.y + 1.0)), f.x), f.y);
  }
  // Диск из зеркальной крошки: внутренние кольца бегут быстрее внешних. Полосы от этого закручивались бы без конца, поэтому каждая живёт CYCLE с
  // и перетекает в новую
  const float CYCLE = 7.0;
  vec4 disk(vec2 h) {
    float r = length(h), t = u_t.x;
    if (r < 2.2) return vec4(0.0);
    float th = atan(h.y, h.x), a = th / 6.2831853, w = 0.62 * pow(3.0 / r, 1.5), body = (1.0 - smoothstep(7.5, 12.4, r)) * smoothstep(2.4, 3.3, r), streak = 0.0;
    for (int i = 0; i < 2; i++) {
      float c = t / CYCLE + 0.5 * float(i), u = fract(c), s = floor(c) * 7.0 + float(i) * 3.0, x = a + w * (u - 0.5) * CYCLE * 0.45;
      streak += (0.65 * vn(vec2(x * 9.0, r * 1.7 + s), 9.0) + 0.35 * vn(vec2(x * 26.0, r * 4.2 + s), 26.0)) * (1.0 - abs(2.0 * u - 1.0));
    }
    streak = smoothstep(0.22, 0.86, streak);
    float beam = 1.0 + 0.6 * cos(th + 0.5);            // край, что летит к нам, ярче
    float heat = clamp(u_t.y * 0.75 + 1.3 / r, 0.0, 1.0);
    vec3 base = mix(mix(vec3(0.16, 0.36, 0.75), vec3(1.0, 0.46, 0.17), smoothstep(0.12, 0.55, heat)), vec3(1.0, 0.84, 0.62), smoothstep(0.62, 1.0, heat));
    vec3 c = base * (0.10 + 0.95 * streak) * (0.16 + 2.1 / r) * beam;
    // зеркальца: поймало свет — вспыхнуло
    float lr = log(r) * 5.0, ring = floor(lr), n = floor(9.0 + ring * 1.7), la = fract(a + t * 0.10 * pow(3.0 / exp((ring + 0.5) / 5.0), 1.5)) * n, id = floor(la), k = h21(vec2(id, ring));
    vec2 q = (vec2(fract(la), fract(lr)) - vec2(0.3 + 0.4 * k, 0.5)) * vec2(3.2, 2.4);
    float on = pow(0.5 + 0.5 * sin(t * (0.8 + 1.7 * k) + k * 40.0), 9.0) * step(0.3, k);
    c += mix(u_n > 0 ? u_c[int(k * 97.0) % u_n] : vec3(1.0), vec3(1.0), 0.4) * exp(-dot(q, q) * 2.2) * on * 1.2 * beam;
    return vec4(c * body, body * (0.55 + 0.4 * streak));
  }
  void main() {
    vec2 q = v_q * vec2(${f1(SPAN)}, ${f1(SPAN * LH / LW)});
    float r = length(q);
    // Там, где луч перестаёт задевать диск, соседние точки карты указывают в разные места: между ними не смешиваем, иначе выходят чёрточки
    vec2 uv = v_q * 0.5 + 0.5, n = vec2(${LW}.0, ${LH}.0);
    ivec2 at = clamp(ivec2(floor(uv * n - 0.5)), ivec2(0), ivec2(n) - 2);
    vec4 m0 = texelFetch(u_m, at, 0), m1 = texelFetch(u_m, at + ivec2(1, 0), 0), m2 = texelFetch(u_m, at + ivec2(0, 1), 0), m3 = texelFetch(u_m, at + 1, 0);
    vec4 lo = min(min(m0, m1), min(m2, m3)), hi = max(max(m0, m1), max(m2, m3)), m = texture(u_m, uv), one = texelFetch(u_m, clamp(ivec2(uv * n), ivec2(0), ivec2(n) - 1), 0);
    if (max(hi.x - lo.x, hi.y - lo.y) > 1.2) m.xy = one.xy;
    if (max(hi.z - lo.z, hi.w - lo.w) > 1.2) m.zw = one.zw;
    float sh = 1.0 - smoothstep(2.50, 2.66, r);
    vec4 a = disk(m.xy), b = disk(m.zw);
    vec4 c = vec4(0.0, 0.0, 0.0, sh);
    c = vec4(b.rgb, b.a) + c * (1.0 - b.a * 0.4);
    c = vec4(a.rgb, a.a) + c * (1.0 - a.a);
    float ph = exp(-pow((r - 2.68) / 0.09, 2.0));
    c.rgb += ph * mix(vec3(0.7, 0.85, 1.0), vec3(1.0, 0.8, 0.55), u_t.y) * 0.9;
    // струи вдоль оси, когда дыра глотнула
    float j = u_g.x * exp(-abs(q.x + 0.14 * q.y) * (1.6 - 0.7 * u_g.x)) * smoothstep(2.2, 4.0, abs(q.y)) * exp(-abs(q.y) * 0.16);
    c.rgb += vec3(0.6, 0.8, 1.0) * j * 1.3;
    float edge = smoothstep(1.0, 0.86, max(abs(v_q.x), abs(v_q.y)));
    o = c * u_t.z * edge;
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
  vec3 spot(vec2 p) { vec2 u = vec2(p.x / 720.0, 1.0 - (p.y - u_hv.x) / u_hv.y); return texture(u_hs, u).rgb + texture(u_hr, u).rgb * 2.5; } // пятно и дымка вокруг него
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
      c /= 1.0 + 0.55 * max(c.r, max(c.g, c.b));   // складки платья видны и в самом ярком пятне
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

  // Чёрная жемчужина: гладкий шар, в котором отражается сам зал — окна, пятна, прожекторы, — и перламутр: цвет зависит от того, под каким углом смотришь
  const VS_PEARL = `#version 300 es
  layout(location=0) in vec2 a_p;
  uniform vec4 u_view, u_at; out vec2 v_q; // u_at: x, y, радиус (px поля), сколько радиусов в одной точке экрана
  void main() { v_q = a_p * 1.12; gl_Position = vec4((u_at.xy + vec2(v_q.x, -v_q.y) * u_at.z) * u_view.xy + u_view.zw, 0.0, 1.0); }`;
  const FS_PEARL = `#version 300 es
  precision highp float;
  in vec2 v_q; out vec4 o;
  uniform vec4 u_at, u_k; uniform int u_n; uniform vec3 u_l[${LAMPS}]; uniform vec3 u_c[${LAMPS}]; // u_k: поворот, видимость, свет от шара, 0
  ${LIB}
  ${HALL}
  // Отлив таитянского жемчуга: в середине зелень, дальше слива, потом морская вода, по краю серебро
  vec3 nacre(float u) {
    vec3 c = mix(vec3(0.16, 0.46, 0.34), vec3(0.50, 0.16, 0.42), smoothstep(0.03, 0.30, u));
    c = mix(c, vec3(0.13, 0.46, 0.58), smoothstep(0.28, 0.60, u));
    return mix(c, vec3(0.62, 0.72, 0.80), smoothstep(0.62, 1.0, u));
  }
  void main() {
    float d = length(v_q), al = (1.0 - smoothstep(1.0 - u_at.w, 1.0 + u_at.w, d)) * u_k.y;
    if (al <= 0.0) discard;
    vec2 m = v_q * min(1.0, 0.999 / max(d, 1e-4));
    vec3 n = vec3(m, sqrt(max(0.0, 1.0 - dot(m, m))));
    float c = cos(u_k.x), s = sin(u_k.x); vec3 w = vec3(n.x * c + n.z * s, n.y, n.z * c - n.x * s); // точка самой жемчужины: по ней видно, что она вертится
    float skin = hn(w.xy * 2.3 + w.z * 1.7 + 7.0) * 0.65 + hn(vec2(w.y * 7.0, w.x * 2.0 + w.z * 3.0)) * 0.35, rim = 1.0 - n.z;
    vec3 room = vec3(0.0); float wet;
    for (int i = 0; i < 7; i++) { // отражение размыто слоями перламутра
      float a = float(i) * 2.4, r = 0.11 * sqrt(float(i));
      vec2 q = m + r * vec2(cos(a), sin(a)); float z = sqrt(max(0.0, 1.0 - dot(q, q)));
      room += hall(u_at.xy + vec2(q.x, -q.y) * z * 640.0, 4.5, vec3(0.0), wet) / 7.0;
    }
    vec3 tone = nacre(clamp(rim + 0.30 * (skin - 0.5), 0.0, 1.0));
    vec3 l = normalize(vec3((C.x - u_at.x) / 100.0, (u_at.y - C.y) / 100.0 + 0.35, 1.1));
    float top = max(dot(n, l), 0.0); vec3 lit = vec3(0.0), hot = vec3(0.0);
    for (int i = 0; i < ${LAMPS}; i++) { if (i >= u_n) break; float k = max(dot(n, normalize(u_l[i] + vec3(0.0, 0.0, 0.55))), 0.0); lit += u_c[i] * pow(k, 12.0); hot += u_c[i] * pow(k, 160.0); }
    float key = max(dot(n, normalize(vec3(-0.46, 0.60, 0.80))), 0.0);
    vec3 col = vec3(0.006, 0.008, 0.011) + tone * (0.045 + 0.20 * top * top * u_k.z + 0.30 * pow(key, 5.0)); // почти чёрная, а свет выходит из глубины
    col += room * mix(vec3(0.8), tone * 2.2, 0.5) * (0.20 + 0.9 * rim * rim) + tone * lit * 0.22 + hot * 0.16;
    col += tone * pow(rim, 2.5) * 0.55 + vec3(1.0, 0.98, 0.96) * (0.30 * pow(key, 40.0) + 0.85 * smoothstep(0.972, 0.996, key));
    o = vec4(col * al, al);
  }`;

  const VS_FULL2 = VS_QUAD; // шар и дыра рисуются четырёхугольником
  // Глубина лежит в двух каналах без потерь: старший байт и младший. Мельчает в две стороны, поэтому разворачиваем один раз
  const FS_DEPTH = `#version 300 es
  precision highp float; uniform sampler2D u_d; out vec4 o;
  void main() { ivec2 n = textureSize(u_d, 0), p = ivec2(gl_FragCoord.xy); vec4 t = texelFetch(u_d, p, 0); o = vec4((t.r * 255.0 * 256.0 + t.g * 255.0) / 65535.0 * 3.0, 0.0, 0.0, 1.0); }`;

  let files = null;
  Q.fetch = () => files || (files = Promise.all(FILES.map(f => fetch(DIR + f).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.blob(); }))).catch(e => { files = null; throw e; }));
  const drawn = {}; // листы гостей: едут, когда гость в списке этой игры
  Q.guest = kind => drawn[kind] || (drawn[kind] = Promise.all(GUESTS[kind].files.map(f => fetch(DIR + f).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.blob(); }))));
  const pause = () => new Promise(r => { setTimeout(r, 20); });

  Q.painter = function (gl, program, full, VS_FULL, hdr, bgSource) {
    const pSpots = program(VS_FULL, FS_SPOTS, true), pRays = program(VS_FULL, FS_RAYS, true), pBall = program(VS_FULL2, FS_BALL, true), pFly = program(VS_FLY, FS_FLY, true), pHole = program(VS_FULL2, FS_HOLE, true);
    const pLens = program(VS_FULL, FS_LENS, true), pDepth = program(VS_FULL, FS_DEPTH, true), pBg = program(VS_FULL, bgSource, true), pGuest = program(VS_GUEST, FS_GUEST, true), pRay = program(VS_RAY, FS_RAY, true), pPearl = program(VS_PEARL, FS_PEARL, true), all = [pSpots, pRays, pBall, pFly, pHole, pLens, pDepth, pBg, pGuest, pRay, pPearl];
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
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
    A.load = async () => {
      const f = await Q.fetch();
      while (parallel && all.some(q => gl.getProgramParameter(q.p, parallel.COMPLETION_STATUS_KHR) === false)) await pause();
      for (const q of all) q.u;
      tex.paint = (await picture(f[0], gl.LINEAR, true))[0]; await pause();
      tex.light = (await picture(f[1], gl.LINEAR, true))[0]; await pause();
      const [d, [w, h]] = await picture(f[2], gl.NEAREST);
      tex.z = hdr ? blank(w, h, gl.LINEAR) : d;
      if (hdr) { onto(tex.z, w, h); gl.useProgram(pDepth.p); bind(0, d); gl.uniform1i(pDepth.u.u_d, 0); full(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteTexture(d); }
      tex.state = texture(gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, ROUND, BELTS, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      if (hdr) { // свет вокруг дыры — полосами: телефону на один раз многовато
        tex.lens = blank(LW, LH, gl.LINEAR);
        for (let y = 0; y < LH; y += 50) {
          if (gl.isContextLost()) throw new Error('context');
          onto(tex.lens, LW, LH); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y, LW, 50); gl.useProgram(pLens.p); full(); gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          await pause();
        }
      }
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
      bind(12, null); bind(15, null);
      onto(tex.spots, sw, sh);
      const u = pSpots.u;
      gl.useProgram(pSpots.p);
      bind(9, tex.z);
      gl.uniform1i(u.u_z, 9); gl.uniform1i(u.u_st, 8);
      gl.uniform4f(u.u_v, e.v0, e.v1 - e.v0, e.warp[0], e.warp[1]); gl.uniform1f(u.u_phi, e.phi); gl.uniform1f(u.u_rain, e.rain);
      lampsOf(u, e);
      full();
      const v = pRays.u;
      gl.useProgram(pRays.p); gl.uniform1i(v.u_s, 9); gl.uniform4f(v.u_v, e.v0, e.v1 - e.v0, 0, 0);
      for (const [i, from, to] of [[0, tex.spots, tex.rays], [1, tex.rays, tex.ray2], [2, tex.ray2, tex.rays]]) { bind(9, from); onto(to, rw, rh); gl.uniform2f(v.u_k, 5.5 * 4 ** i, i === 2 ? 1 : 0); full(); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    };
    A.hall = (u, e) => { hang(); hallOf(u, e); }; // для программы фона (renderer.js)
    A.draw = (mode, view, w, e, n) => {
      hang(); bind(8, tex.state);
      const q = mode === 'fly' ? pFly : mode === 'hole' ? pHole : pBall, u = q.u;
      gl.useProgram(q.p);
      gl.uniform4fv(u.u_view, view);
      lampsOf(u, e);
      if (mode !== 'hole') { hallOf(u, e); gl.uniform1i(u.u_nb, e.nb); if (e.nb) { gl.uniform4fv(u.u_b, e.b); gl.uniform3fv(u.u_bc, e.bc); } }
      if (mode === 'fly') {
        gl.bindVertexArray(fVao); gl.bindBuffer(gl.ARRAY_BUFFER, fBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * FL);
        gl.drawArrays(gl.TRIANGLES, 0, n);
      } else {
        if (mode === 'hole') {
          bind(10, tex.lens); gl.uniform1i(u.u_m, 10);
          gl.uniform4f(u.u_at, X, Y, SPAN * e.rs, SPAN * LH / LW * e.rs); gl.uniform4f(u.u_t, e.t, e.heat, e.show, 0); gl.uniform3f(u.u_g, e.jet, 0, 0);
        } else {
          gl.uniform4f(u.u_at, X + e.dx, Y + e.dy, R + 1.5, R + 1.5); gl.uniform1i(u.u_st, 8);
          gl.uniform1f(u.u_phi, e.phi); gl.uniform1f(u.u_px, R * w / 720); gl.uniform4fv(u.u_core, e.core); gl.uniform4fv(u.u_in, e.inside);
        }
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
      gl.uniform4f(u.u_fs, 1 / cols, 1 / rows, f1 === f0 ? 0 : o.f - f0, kind === 'ghosts' ? 1 : 0); gl.uniform4f(u.u_k, o.show, o.glow || 0, e.on, kind === 'octo' ? 0.62 : 1);
      gl.bindVertexArray(qVao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null);
    };
    A.ray = (view, t, x0, y0, x1, y1, w0, w1, k0, k1, c) => {
      const u = pRay.u;
      gl.useProgram(pRay.p); gl.uniform4fv(u.u_view, view); gl.uniform4f(u.u_seg, x0, y0, x1, y1); gl.uniform4f(u.u_wid, w0, w1, k0, k1); gl.uniform4f(u.u_c, c[0], c[1], c[2], t);
      gl.bindVertexArray(qVao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null);
    };
    A.pearl = (view, w, e, x, y, r, a, k) => {
      const u = pPearl.u;
      hang(); gl.useProgram(pPearl.p); gl.uniform4fv(u.u_view, view); hallOf(u, e); lampsOf(u, e);
      gl.uniform4f(u.u_at, x, y, r, 720 / (w * r)); gl.uniform4f(u.u_k, a, k, e.on, 0);
      gl.bindVertexArray(qVao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null);
    };
    A.lens = () => !!tex.lens;
    return A;
  };
})(window.AK);
