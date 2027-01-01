'use strict';
// Музыкальная шкатулка внутри зеркального шара: заводной ключ и свет её лампы, который бьёт из шара через выбитые зеркала
// (правила — disco.js, сам механизм — disco-works.js, остальные шейдеры — disco-gl.js).
(function (AK) {
  const D = AK.Disco, W = AK.DiscoWorks, { BELTS, ROWS } = D;
  const f1 = v => (Number.isInteger(v) ? v + '.0' : String(+v.toFixed(5)));
  const M = AK.DiscoMech = { MAP: [320, 160] };

  // ---------- Ключ ----------
  // Заводной ключ — маленький штурвал лайнера, плоский и резной: лучи идут через настоящую форму, поэтому он честно поворачивается в любую
  // сторону и блестит. Мерки — px поля, y вверх, ось — y. key(p): расстояние до металла и материал (0 — латунь, 1 — рубин)
  M.KEY = { W: 25, H: 40 };
  M.SHAPE = `float cham(float a, float b, float c) { return max(max(a, b), (a + b) * 0.70711 + c); } // пересечение со снятой фаской
  float slab(float d, float z, float h, float c) { return cham(d, abs(z) - h, c); }
  // Стержень: точёный, с валиками, внизу — гранёное гнездо под квадратную ось
  float stem(vec3 p, float top) {
    vec2 c = vec2(length(p.xz), p.y); float y = p.y + 12.0;
    float r = 1.45 + 0.60 * exp(-y * y * 0.12), rod = cham(c.x - r, abs(p.y - (top - 24.0) * 0.5) - (top + 24.0) * 0.5, 0.0);
    float b1 = length(vec2(c.x - 1.9, p.y + 4.0)) - 0.95, b2 = length(vec2(c.x - 1.8, p.y + 6.4)) - 0.62, b3 = length(vec2(c.x - 2.1, p.y + 18.4)) - 0.95;
    vec2 q = abs(p.xz); float sq = max(q.x, q.y) - 3.35, box = cham(max(sq, (q.x + q.y) * 0.70711 - 3.95), abs(p.y + 24.2) - 4.6, 0.7);
    box = max(box, -max(max(q.x, q.y) - 1.9, -(p.y + 23.5)) ); // гнездо пустое
    box = max(box, 0.55 - length(vec2(sq + 0.1, p.y + 21.6)));
    return min(min(rod * 0.9, min(b1, min(b2, b3))), box * 0.95);
  }
  vec2 key(vec3 p) {
    vec3 a = p - vec3(0.0, 15.0, 0.0); float r = length(a.xy), z = abs(a.z);
    float ring = slab(abs(r - 13.6) - 2.15, a.z, 1.55, 0.55);
    ring = max(ring, 0.80 - length(vec2(r - 13.6, z - 1.75)));       // проточка по кругу
    vec2 q = abs(a.xy); if (q.y > q.x) q = q.yx; const vec2 n = vec2(-0.38268, 0.92388); q -= 2.0 * max(dot(q, n), 0.0) * n; // восемь спиц — одна
    float x = q.x, w = length(vec2(q.y, z * 1.12));
    float inner = 0.95 + 0.75 * exp(-(x - 8.1) * (x - 8.1) * 0.55), grip = 0.95 + 1.10 * smoothstep(15.8, 20.6, x) * sqrt(max(1.0 - pow(max(x - 20.6, 0.0) / 3.3, 2.0), 0.0)) - 0.95 * smoothstep(22.6, 23.9, x);
    float spoke = max(w - (x < 13.6 ? inner : grip), x - 23.8) * 0.66; // рукояти
    if (a.y < -1.0 && abs(a.x) < 3.0 && r > 13.0) spoke = 9.0;           // вместо нижней — стержень
    float stud = length(vec3(q.x - 13.6, q.y, z - 1.5)) - 1.15;          // заклёпки там, где спица держит обод
    float hub = slab(r - 4.7, a.z, 2.2, 0.8); hub = max(hub, 0.5 - length(vec2(r - 3.75, z - 2.2)));
    float gem = length(vec3(a.xy, z - 1.5)) - 2.35;
    float d = min(min(ring, spoke), min(hub, stud));
    d = min(d, stem(p, 1.0));
    return gem < d ? vec2(gem, 1.0) : vec2(d, 0.0);
  }`;
  M.FS_KEY = (lib, hall, room) => `#version 300 es
  precision highp float;
  in vec2 v_q; out vec4 o;
  uniform vec4 u_at; uniform vec2 u_k; uniform float u_px; uniform mat3 u_m; // u_at — см. VS_QUAD; u_k: px поля в мерке, видимость; мерок в точке экрана; от зрителя — к осям ключа
  ${lib}${hall}${room}
  ${M.SHAPE}
  void main() {
    vec2 p = v_q * u_at.zw / u_k.x; vec3 a = u_m * vec3(p, 40.0), dir = -u_m[2]; float t = 0.0, tn = 0.0, d = 1.0, near = 1e3; bool hit = false;
    for (int i = 0; i < 56; i++) { d = key(a + dir * t).x; if (d < near) { near = d; tn = t; } if (d < 0.02 + 0.10 * u_px) { hit = true; break; } t += d * 0.92; if (t > 80.0) break; }
    float al = hit ? 1.0 : 1.0 - smoothstep(0.0, 0.9 * u_px, near); // край сглажен тем, насколько близко прошёл луч
    al *= u_k.y; if (al <= 0.003) discard;
    vec3 q = a + dir * (hit ? t : tn); float h = max(0.05, 0.62 * u_px); vec2 e = vec2(h, -h);
    vec3 g = e.xyy * key(q + e.xyy).x + e.yyx * key(q + e.yyx).x + e.yxy * key(q + e.yxy).x + e.xxx * key(q + e.xxx).x, k = normalize(g + 1e-6), n = normalize(k * u_m); // k — в осях ключа, n — к зрителю
    n = normalize(vec3(n.xy, max(n.z, 0.03)));
    bool ruby = key(q).y > 0.5;
    // где металл выступает, позолота стёрта до блеска; в углублениях — патина
    float worn = smoothstep(0.30, 0.95, key(q - k * 1.1).x / 1.1 + 1.0), deep = 1.0 - clamp(key(q + k * 1.8).x / 1.8, 0.0, 1.0), wide = 1.0 - clamp(key(q + k * 5.0).x / 5.0, 0.0, 1.0);
    float spot = hn(q.xy * 0.55 + q.z * 0.31) * 0.65 + hn(q.xy * 1.9 + 7.0) * 0.35;
    float fine = smoothstep(0.75, 0.25, u_px), green = clamp(1.35 * deep + 0.35 * wide + 0.8 * (spot - 0.60) - 0.75 * worn, 0.0, 1.0) * (0.45 + 0.55 * fine); // издали патина слилась бы в грязь
    vec3 pt = vec3((u_at.x - C.x) / 100.0, (C.y - u_at.y) / 100.0, 0.6) + vec3(v_q * u_at.zw, 0.0) / 100.0, V = normalize(pt - vec3(0.0, 0.0, EYE)), r = reflect(V, n);
    vec3 gilt = mix(vec3(1.0, 0.67, 0.27), vec3(1.0, 0.84, 0.52), worn);
    float nv = max(-dot(V, n), 0.0), fres = pow(1.0 - nv, 4.0);
    vec3 L = u_csea * 0.45 + u_clamp * 0.55 + u_cball * 0.6; // латунь отражает зал: светлый потолок, тёмную кромку карниза, тёплый низ
    float y = r.y + 0.10 * r.x, sky = smoothstep(0.02, 0.42, y) * (1.0 - 0.75 * smoothstep(0.50, 0.60, y) * (1.0 - smoothstep(0.72, 0.84, y))), low = smoothstep(-0.05, -0.75, y);
    vec3 env = room(pt, r, 4.0) * 1.3 + L * (0.11 + 1.10 * sky + 0.38 * low), c = env * mix(gilt, vec3(1.0), 0.20 * sky + 0.75 * fres) * (0.80 + 0.45 * worn) + min(glints(pt, r, 7.0), vec3(1.2)) * mix(gilt, vec3(1.0), 0.3) * 0.35;
    vec3 to = -pt; float close = 1.0 / (0.6 + dot(to, to) * 0.35), lit = max(dot(n, normalize(vec3(-0.45, 0.75, 0.62))), 0.0), power = 0.25 + 0.75 * min(1.0, dot(L, vec3(0.7)));
    vec3 ball = u_cball * close * max(dot(n, normalize(to + vec3(0.0, 0.0, 0.5))), 0.0);
    c += gilt * (0.030 + ball * 0.30 + 0.22 * L * (0.35 + 0.65 * lit));
    c += vec3(1.0, 0.93, 0.80) * (pow(lit, 90.0) * 1.0 + 0.12 * pow(lit, 8.0)) * power * (0.55 + 0.75 * worn);
    vec3 rust = mix(vec3(0.055, 0.045, 0.030), vec3(0.10, 0.26, 0.21), smoothstep(0.45, 0.70, spot)) * (0.10 + 0.55 * lit + 0.25 * max(n.y, 0.0)) * (0.35 + 1.5 * L) + vec3(0.10, 0.12, 0.09) * ball;
    c = mix(c, rust, green * 0.88);
    if (ruby) { c = vec3(0.55, 0.012, 0.045) * (0.25 + 0.9 * pow(1.0 - nv, 1.5) + 0.7 * lit) * (0.5 + 1.2 * L) + env * (0.10 + 0.6 * fres) + vec3(1.0, 0.8, 0.8) * pow(lit, 60.0) * 1.3 * power; }
    c /= 1.0 + 0.42 * max(max(c.r, max(c.g, c.b)) - 0.55, 0.0) * (1.6 - 0.6 * fine); // рядом с сердцем светло, но видно, что это латунь
    c *= mix(1.0, 0.30 + 0.70 * (1.0 - deep), 0.55 + 0.45 * fine) * (0.78 + 0.22 * (1.0 - wide));
    o = vec4(c * al, al);
  }`;

  // ---------- Свет изнутри ----------
  // Куда лампа светит: карта направлений от середины шара (вдоль — поворот вокруг оси, вниз — от макушки). Светло там, где зеркало
  // выбито. Половина силы света: r — пятно на стене (тени шестерён на него ложатся уже там: им нужна точность), g — луч в воздухе
  M.FS_MAP = `#version 300 es
  precision highp float;
  in vec2 v_uv; out vec4 o;
  uniform sampler2D u_st; uniform float u_phi;
  uniform float u_shell; uniform mat3 u_ball; // скорлупа на месте 0…1; оси шара → к зрителю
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
    float air = 1.0 - 0.85 * shadeAt(vec3(cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon)) * u_ball, 2.0);
    vec2 v = vec2(open, open * air);
    v = mix(vec2(0.80, 0.12 + 0.88 * smoothstep(0.35, 1.0, air)), v, u_shell); // скорлупы нет: светит отовсюду, где нет шестерни
    o = vec4(v, 0.0, 2.0) * 0.5;
  }`;
})(window.AK);
