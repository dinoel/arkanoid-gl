'use strict';
// Музыкальная шкатулка внутри зеркального шара: заводной ключ и свет её лампы, который бьёт из шара через выбитые зеркала
// (правила — disco.js, сам механизм — disco-works.js, остальные шейдеры — disco-gl.js).
(function (AK) {
  const D = AK.Disco, W = AK.DiscoWorks, { BELTS, ROWS } = D;
  const f1 = v => (Number.isInteger(v) ? v + '.0' : String(+v.toFixed(5)));
  const M = AK.DiscoMech = { MAP: [320, 160] };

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
  // Куда лампа светит: карта направлений от середины шара (вдоль — поворот вокруг оси, вниз — от макушки). Светло там, где зеркало
  // выбито. Половина силы света: r — пятно на стене (тени шестерён на него ложатся уже там: им нужна точность), g — луч в воздухе
  M.FS_MAP = `#version 300 es
  precision highp float;
  in vec2 v_uv; out vec4 o;
  uniform sampler2D u_st; uniform float u_phi;
  uniform vec3 u_lm; // скорлупа на месте 0…1, просвет большого колеса: где (рад, y вверх) и половина
  const float PI = 3.14159265, TAU = 6.2831853;
  const float ROWN[${BELTS}] = float[${BELTS}](${ROWS.map(q => f1(q.n)).join(', ')});
  ${W.SHADE}
  float hole(float i, int b) { // мягкие края: лампа — не точка
    if (b < 0 || b >= ${BELTS}) return 0.0;
    vec4 s = texelFetch(u_st, ivec2(int(mod(i, ROWN[b])), b), 0);
    return s.r < 0.1 ? s.b : s.r < 0.75 ? 0.05 : 0.0;
  }
  void main() {
    float lon = v_uv.x * TAU, lat = (0.5 - v_uv.y) * PI, bc = v_uv.y * ${f1(BELTS)}, open = 0.0;
    for (int i = 0; i < 9; i++) {
      float y = bc + (float(i / 3) - 1.0) * 0.10; int b = int(floor(y)); float n = b >= 0 && b < ${BELTS} ? ROWN[b] : 1.0;
      open += hole(floor(fract((lon + (float(i % 3) - 1.0) * 0.022 / max(cos(lat), 0.15) - u_phi) / TAU) * n), b) / 9.0;
    }
    float air = 1.0 - 0.85 * shadeAt(vec3(cos(lat) * sin(lon - u_phi), sin(lat), cos(lat) * cos(lon - u_phi)), 2.0);
    vec2 v = vec2(open, open * air);
    if (u_lm.x < 1.0) { // осталось большое колесо: ярче всего там, где выломаны зубья
      vec3 d = vec3(cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon));
      float beam = 1.0 - smoothstep(u_lm.z * 0.55, u_lm.z + 0.12, abs(mod(atan(d.y, d.x) - u_lm.y + PI, TAU) - PI));
      v = mix(vec2(0.50 + 0.45 * beam, air * (0.30 + 0.75 * beam)), v, u_lm.x);
    }
    o = vec4(v, 0.0, 2.0) * 0.5;
  }`;
})(window.AK);
