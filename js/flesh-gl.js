'use strict';
// Видеокарта живого корабля («Инкубатор»; правила — flesh.js, что где стоит — flesh-draw.js). Приезжает, когда корабль близко (renderer.js big).
//
// Лист плоти рассчитан заранее (tools/flesh/tile.py): кишки, перепонки, сосуды, волдыри, поры. На нём только краска и наклон поверхности —
// свет настоящий: прожекторы, мяч, светящаяся жижа и сердце. Из одного листа сделан и корпус (HULL), и всё, что в нём висит (LIB — вариант
// главной программы с define MEAT): мясо, мешок с жижей, яйцо с зародышем, глаз, слизь, зуб, коготь.
// Чем выше, тем глубже в теле (body.js): у желудка, кладки и лёгких свои стены (wall), у сердца и мозга — свой оттенок. Границы неровные, ткань врастает
// в ткань. Стенка желудка вздувается горбом, яйца просвечивают янтарём, лёгкие на вдохе светятся.
// Мяч светит сквозь плоть (through): подлетел или утонул — она наливается красным, и видны сосуды.
(function (AK) {
  const Q = AK.FleshGL = {};
  const FILE = 'art/flesh.webp', N = 1024, P = 720, WALLS = 'art/body.webp', E = 512; // стены желудка, кладки и лёгких (tools/flesh/body.py) — по E точек на лист
  // Материалы: номера — для вершин (renderer.js R.meatPoly, meatDisc, meatStrip)
  const M = Q.M = { FLESH: 1000, SAC: 1001, EGG: 1002, EYE: 1003, SLIME: 1004, TOOTH: 1005, CLAW: 1006, WEB: 1007, BONE: 1008, MUSCLE: 1009, NERVE: 1010, VEIN: 1011, WORM: 1012, LUNG: 1013, GORE: 1014 };
  Q.LIB = `
  uniform sampler2D u_ma, u_mb; // краска; наклон по x и y, кровь под кожей, жижа в волдыре
  uniform mediump sampler2DArray u_wa, u_wb; uniform float u_walls, u_time; // стены тела — те же два листа, четвёртый — рана изнутри; приехали ли
  uniform sampler2D u_sore; // поля ран (gore.js): глубина, свежесть, кислота, плёнка
  uniform float u_won, u_sunk; uniform vec4 u_shore[16]; // вода: есть ли, уходит ли под неё то, что рисуем (раны, черви и потёки на корпусе), y кромки в 64 узлах
  const vec3 GOO = vec3(0.34, 0.95, 0.12), KEY = vec3(-0.447, -0.745, 0.496), MID = vec3(-0.258, -0.431, 0.864); // свет сверху слева и середина между ним и глазом
  float pw(float x, float y) { return pow(max(x, 1e-5), y); } // синус на телефоне бывает чуть меньше −1, а степень от отрицательного — не число: оно расползлось бы чёрным на весь экран
  vec2 lean = vec2(0.0); // куда наклонена поверхность: с той стороны и берём свет
  vec2 un(vec2 v) { v = v * 2.0 - 1.0; return v / sqrt(max(1.0 - v * v, 0.03)); }
  float hm(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float shoreN(int i) { i = clamp(i, 0, 63); return u_shore[i >> 2][i & 3]; }
  // Под водой гаснет и тает так же, как сам корпус (FS_HULL)
  vec4 sunk(vec4 c) {
    vec2 f = gl_FragCoord.xy / u_res; f.y = f.y * u_vy.x + u_vy.y; vec2 p = vec2(f.x, 1.0 - f.y) * vec2(720.0, 960.0); float s = clamp((p.x - 16.0) / 688.0, 0.0, 1.0) * 63.0; int i = int(s);
    float d = p.y - mix(shoreN(i), shoreN(i + 1), smoothstep(0.0, 1.0, s - float(i))); if (d < -1.0) return c; float k = smoothstep(-1.0, 1.0, d);
    c.rgb = mix(c.rgb, c.rgb * exp(-vec3(0.020, 0.008, 0.006) * d) * vec3(0.5, 0.8, 0.9), k); return c * (1.0 - k * (0.35 + 0.65 * smoothstep(0.0, 260.0, d)));
  }
  // Свет мяча, который прошёл сквозь плоть: красный доходит дальше всех
  vec3 through() {
    vec2 f = gl_FragCoord.xy / u_res; f.y = f.y * u_vy.x + u_vy.y;
    vec2 p = vec2(f.x, 1.0 - f.y) * vec2(720.0, 960.0); vec3 s = vec3(0.0);
    for (int i = 0; i < u_ns; i++) if (u_sd[i].z < -1.0) { float D = length(p - u_sp[i].xy); s += lum(u_sc[i]) * vec3(exp(-D / 46.0), 0.34 * exp(-D / 25.0), 0.22 * exp(-D / 18.0)); }
    return min(s * 0.20, vec3(1.3));
  }
  // Мокрая плёнка: в ней отражаются небо, лампы, мяч и всё, что светится. f — её нормаль, k — насколько мокро
  vec3 wet(vec3 f, vec2 dome, float k) {
    float e = 1.0 - f.z, s = max(dot(f, MID), 0.0), b = pw(s, 22.0), h = pw(s, 150.0);
    if (u_gloss > 0.0) { nrm = f; hue = vec3(0.92, 1.0, 0.94) * k; shine = hue * mirror(dome, f.xy * 84.0) * 0.9; }
    return (mix(vec3(0.05, 0.08, 0.05), vec3(0.30, 0.38, 0.46), smoothstep(-0.25, 0.8, -f.y)) * e * e * 1.5 + vec3(0.62, 0.70, 0.62) * b * 0.13 + vec3(0.95, 1.0, 0.95) * h * 0.75) * k;
  }
  // От середины к краю (1 — край). У совсем тонких концов видеокарта продолжает плоскость треугольника далеко за край: там r в тысячи, r в пятой —
  // бесконечность, а на нуль покрытия — «не число», и оно расползается чёрным. Дальше полутора не бывает
  vec2 rim() { return clamp(v_edge.xy, -1.5, 1.5); }
  float cover(float r) { return clamp(0.5 + (1.0 - r) / max(fwidth(r), 1e-4), 0.0, 1.0); }
  // ---- Мясо. v_uv.xy — точка в координатах кирпича, v_edge.xy — от середины к краю (1 — край), v_edge.z — толчок крови 0…1,
  // v_col — оттенок и насколько ранен, v_lit.yz / 7 — где рана. kind: 0 — просто мясо, 1 — мышца (волокна), 2 — нерв (светятся сосуды)
  vec4 flesh(float kind) {
    vec2 p = v_uv.xy, d = rim(), dx = dFdx(p), dy = dFdy(p); float r = length(d), px = max(length(dx), 1e-4), t = u_time, hurt = v_col.a;
    vec4 b = texture(u_mb, p / 250.0); vec3 a = texture(u_ma, p / 250.0).rgb;
    vec2 g = un(b.rg), s = un(texture(u_mb, p / 640.0 + vec2(0.31, 0.17 - t * 0.008)).rg); // поверх медленно сползает слизь
    float fib = 0.0, ph = (p.y + 5.0 * sin(p.x * 0.034) + 9.0 * (a.g - 0.4)) * 0.90;
    if (kind > 0.5 && kind < 1.5) { fib = sin(ph) * (0.75 + 0.25 * sin(p.x * 0.11 + p.y * 0.4)); g = g * 0.6 + vec2(0.0, 0.62 * cos(ph)); } // пучки волокон вдоль клетки
    g = vec2(dot(g, dx), -dot(g, dy)) / px; s = vec2(dot(s, dx), -dot(s, dy)) / px;
    vec2 dome = d * (0.20 + 1.7 * r * r * r);
    // рана: рваная дыра, в глубине светится жижа
    vec2 w = d - v_lit.yz / 7.0; float q = length(w) + 0.30 * (b.b - 0.30) + 0.38 * (a.g - 0.42) + 0.10 * (un(b.rg).x - un(b.rg).y) * 0.5, open = hurt * 0.60 - q, hole = hurt > 0.0 ? smoothstep(-0.02, 0.07, open) : 0.0, lip = hurt > 0.0 ? smoothstep(-0.20, -0.03, open) * (1.0 - hole) : 0.0;
    vec2 in1 = w / max(length(w), 1e-3);
    vec3 n = normalize(vec3(dome - g * 0.48 + in1 * (lip * 0.9 - hole * 1.3), 0.85)), f = normalize(vec3(dome * 0.9 - g * 0.15 - s * 0.20 + in1 * (lip * 0.8 - hole), 1.0));
    float sh = clamp(dot(n, KEY) / KEY.z, 0.05, 1.7);
    vec3 c = mix(vec3(dot(a, vec3(0.4, 0.4, 0.2))) * 1.25, a, 0.62) * v_col.rgb * 2.1;
    c *= 0.26 + 0.80 * sh;
    if (kind > 0.5 && kind < 1.5) c = c * (0.94 + 0.22 * fib) + vec3(0.26, 0.17, 0.15) * smoothstep(0.55, 1.0, fib) * smoothstep(0.25, 0.9, r) * (0.3 + 0.5 * sh); // к концам волокна белеют: сухожилия
    c = mix(c, c * 0.35 + vec3(0.16, 0.20, 0.035), b.a * (kind > 1.5 ? 0.0 : 0.8));                                     // прыщи с жижей
    c = mix(vec3(dot(c, vec3(0.35, 0.45, 0.20))), c, 0.84) + v_col.rgb * vec3(0.9, 0.36, 0.42) * pw(r, 5.0) * 0.26;                                   // тонкий край просвечивает
    c = mix(c, c * 1.25 + vec3(0.13, 0.07, 0.07), lip); c = mix(c, vec3(0.085, 0.010, 0.022) * (0.5 + sh), hole);
    glow = through() * (v_col.rgb * vec3(1.15, 0.9, 0.8) + 0.05) * (1.0 - 0.72 * b.b) * (1.0 - 0.35 * r) + vec3(0.55, 0.05, 0.04) * b.b * v_edge.z * 0.30 + GOO * b.a * 0.14
      + GOO * smoothstep(0.03, 0.34, open) * step(0.001, hurt) * (0.50 + 0.18 * sin(t * 3.0 + p.x * 0.1));
    if (kind > 1.5) { float run = pw(0.5 + 0.5 * sin(r * 9.0 - t * 5.0), 3.0), e = clamp(b.b * 1.6, 0.0, 1.0); glow += vec3(0.22, 0.48, 1.0) * (e * (0.45 + 0.9 * run) + 0.16 * (1.0 - r)) * (0.8 + 2.2 * v_edge.z) + vec3(0.75, 0.88, 1.0) * e * e * v_edge.z * 1.5; }
    c += wet(f, d, 1.0);
    c *= 1.0 - 0.75 * smoothstep(0.86, 1.0, r);
    float k = cover(r); lean = n.xy; glow *= k; hue *= k; shine *= k;
    return vec4(c, 1.0) * k;
  }
  // ---- Мешок с жижей и яйцо. v_uv.xy — px от середины (не поворачивается: уровень всегда лежит), v_edge.z — радиус;
  // v_col — что за мешок (0…1), наклон уровня и сам уровень (0,5 — ровно, посередине), вспышка
  vec4 sac(bool egg) {
    vec2 p = v_uv.xy, d = rim(); float R = v_edge.z, r = length(d), z = sqrt(max(0.0, 1.0 - r * r)), t = u_time, id = v_col.r, flash = v_col.a;
    float ripe = egg ? clamp((v_col.b - 0.16) / 0.84, 0.0, 1.0) : 0.0, full = egg ? 0.16 : v_col.b; // яйцо зреет: из зелёного — в оранжевое, зародыш растёт и бьётся
    vec3 C = egg ? mix(vec3(0.78, 0.84, 0.20), vec3(1.0, 0.36, 0.07), ripe) : GOO;
    vec4 b = texture(u_mb, p / 380.0 + id * vec2(0.37, 0.71)); vec3 a = texture(u_ma, p / 380.0 + id * vec2(0.37, 0.71)).rgb;
    vec2 g = un(b.rg); vec3 n = normalize(vec3(d * (0.16 + 1.5 * r * r * r) - g * 0.16, 0.9));
    vec2 q = p * (1.0 - 0.10 * r * r) - clamp(g, -1.0, 1.0) * 0.5;                                                       // что внутри, видно через выпуклую стенку
    float lv = (full * 2.0 - 1.0) * R + (v_col.g * 2.0 - 1.0) * q.x + 1.7 * sin(q.x * 0.12 + t * 2.6 + id * 9.0) + 0.9 * sin(q.x * 0.25 - t * 3.7) - 0.13 * R * smoothstep(0.70, 1.0, r);
    float dep = q.y - lv, in1 = smoothstep(-0.9, 0.9, dep), murk = texture(u_ma, q / 300.0 + vec2(0.04 * sin(t * 0.3), t * 0.018)).g;
    float fire = 0.34 + 0.50 * z * z * smoothstep(0.0, 0.7 * R, dep) + 0.16 * exp(-max(dep, 0.0) / 7.0);
    vec3 liq = C * fire * (0.62 + 0.85 * murk); float foam = 0.0;
    for (float i = 0.0; i < 7.0; i++) { // пузыри всплывают и лопаются у поверхности
      if (egg && i > 2.5) break;
      float h = hm(vec2(i * 1.7, id * 31.0)), u = t * (0.20 + 0.16 * h) + h * 7.0, k = fract(u), e = hm(vec2(floor(u), i + id * 17.0)), rb = R * (0.045 + 0.085 * e) * (0.55 + 0.45 * k);
      vec2 o = q - vec2((e - 0.5) * 1.25 * R + 3.0 * sin(t * 2.4 + i * 2.0), mix(R * 0.86, lv + rb * 0.6, k)); float l = length(o) / rb, on = smoothstep(1.0, 0.97, k);
      liq = mix(liq, liq * 0.72 + C * 0.10, on * smoothstep(1.0, 0.7, l)); foam += on * (smoothstep(0.26, 0.0, abs(l - 0.90)) * (0.30 + 0.5 * max(0.0, dot(o, vec2(0.5, 0.8)) / rb)) + 0.95 * smoothstep(0.32, 0.12, length(o / rb + vec2(0.34, 0.42))));
    }
    vec3 lit = vec3(0.0);
    if (egg) { // зародыш: свернулся, вздрагивает, просвечивает по краю
      float tw = (0.30 + 0.5 * ripe) * pw(max(0.0, sin(t * (0.9 + 1.6 * ripe) + id * 20.0)), 24.0 - 18.0 * ripe) * sin(t * 24.0), w = id * 6.28 + 0.22 * sin(t * 0.5 + id * 9.0) + tw, cs = cos(w), sn = sin(w); vec2 e = mat2(cs, sn, -sn, cs) * (q / R - vec2(0.0, 0.10)) * (1.30 - 0.38 * ripe);
      float th = atan(e.y, e.x + 1e-5), u = clamp((th + 2.7) / 4.7, 0.0, 1.0), rc = 0.33 + 0.02 * sin(th * 3.0 + t * 2.2), wd = mix(0.02, 0.155, smoothstep(0.0, 0.85, u)) * (1.0 + 0.10 * sin(th * 26.0));
      float sd = max(abs(length(e) - rc) - wd, th < -2.7 ? 0.1 : th - 2.05); vec2 hd = e - 0.34 * vec2(cos(2.05), sin(2.05)); sd = min(sd, length(hd * vec2(1.0, 0.86)) - 0.205);
      float body = smoothstep(0.03, -0.05, sd); liq = mix(liq, vec3(0.070, 0.022, 0.018) + liq * 0.16, body); lit = (vec3(0.75, 0.22, 0.05) * smoothstep(-0.14, 0.0, sd) * 0.34 + vec3(0.5, 0.05, 0.03) * exp(-abs(abs(length(e) - rc)) * 40.0) * 0.22 * (0.6 + 0.4 * sin(t * 5.0))) * body;
      lit += vec3(1.0, 0.42, 0.06) * smoothstep(0.060, 0.030, length(hd - vec2(0.06, 0.03))) * (0.65 + 0.35 * sin(t * 1.7 + id * 5.0));
    }
    vec3 gas = C * 0.045 * (0.5 + z) + vec3(0.012, 0.016, 0.008) + C * 0.20 * exp(-max(-dep, 0.0) / 9.0) * (0.4 + 0.6 * z);
    float line = exp(-abs(dep) / 1.5) * smoothstep(1.0, 0.86, r);
    vec3 in2 = mix(gas, liq + C * foam * 0.75 + lit, in1) + mix(C, vec3(1.0), 0.45) * line * 0.50;
    // стенка: сосуды поверх, по краю её держит мясо
    float vn = clamp(b.b * 1.3, 0.0, 1.0), rim = smoothstep(0.74, 0.96, r + 0.16 * (a.g - 0.42)), sh = clamp(dot(n, KEY) / KEY.z, 0.05, 1.7);
    vec3 c = mix(vec3(0.040, 0.030, 0.016), vec3(0.20, 0.030, 0.045), vn) * (0.4 + sh) * (0.25 + 0.75 * r); c = mix(c, a * vec3(0.80, 0.42, 0.50) * (0.25 + 0.85 * sh), rim);
    glow = in2 * (1.0 - rim) * (1.0 - 0.70 * vn) * (1.0 + 1.3 * flash) + C * flash * 0.25 * (1.0 - rim) + through() * mix(C * 0.5, vec3(0.55, 0.20, 0.20), rim) + C * rim * (1.0 - smoothstep(0.90, 1.0, r)) * 0.10;
    vec3 f = normalize(vec3(d * (0.25 + 1.15 * r * r) - g * 0.10, 1.0)); c += wet(f, d, 1.0);
    float side = dot(d / max(r, 1e-3), vec2(-0.55, -0.835)); glow += vec3(0.85, 1.0, 0.88) * (smoothstep(0.050, 0.012, abs(r - 0.78 + 0.02 * g.x)) * smoothstep(0.80, 0.97, side) * 0.85 + smoothstep(0.055, 0.03, length(d - vec2(-0.10, -0.72))) * 0.6) + C * smoothstep(0.55, 0.85, dot(d, vec2(0.5, 0.80))) * (1.0 - rim) * 0.30; // дуга блика по выпуклой стенке и свет, собранный у дна
    c *= 1.0 - 0.75 * smoothstep(0.88, 1.0, r);
    float k = cover(r); lean = n.xy; glow *= k; hue *= k; shine *= k;
    return vec4(c, 1.0) * k;
  }
  // ---- Глаз. v_uv.xy — px от середины, v_edge.z — радиус, v_col — куда смотрит (0,5 — прямо), насколько закрыт, насколько ранен
  vec4 eye() {
    vec2 p = v_uv.xy, d = rim(); float R = v_edge.z, r = length(d), t = u_time, lid = v_col.b, hurt = v_col.a;
    vec4 b = texture(u_mb, p / 340.0 + 0.13); vec3 a = texture(u_ma, p / 340.0 + 0.13).rgb;
    vec3 n = normalize(vec3(d * (0.25 + 1.0 * r * r), 0.9)); vec2 e = p / R - (v_col.rg * 2.0 - 1.0) * 0.52; e *= 1.0 + 0.30 * dot(e, e) * dot(d, d);
    float q = length(e), sh = clamp(dot(n, KEY) / KEY.z, 0.08, 1.5), vn = clamp(b.b * 1.5, 0.0, 1.0) * smoothstep(0.30, 0.95, r);
    vec3 c = mix(vec3(0.82, 0.76, 0.50), vec3(0.60, 0.36, 0.20), smoothstep(0.35, 1.0, r)) * (0.85 + 0.3 * a.g); c = mix(c, vec3(0.50, 0.035, 0.045), clamp(vn * (0.85 + hurt) + 0.30 * smoothstep(0.72, 1.0, r) + 0.28 * hurt, 0.0, 0.9)); c *= 0.28 + 0.72 * sh;
    // радужка лежит глубже роговицы: при взгляде вбок сдвигается
    vec2 f = e + n.xy * 0.045; float qf = length(f), an = atan(f.y, f.x + 1e-5) / 6.2831853, fib = 0.5 + 0.5 * clamp(un(texture(u_mb, vec2(an * 3.0, qf * 0.42 + 0.2)).rg).x * 1.2, -1.0, 1.0), ir = smoothstep(0.47, 0.445, q);
    vec3 io = mix(vec3(1.0, 0.66, 0.08), vec3(0.42, 0.52, 0.04), smoothstep(0.16, 0.44, qf)) * (0.22 + 0.95 * fib) * (1.0 - 0.75 * smoothstep(0.37, 0.46, qf)) * (0.75 + 0.5 * smoothstep(-0.3, 0.4, f.y));
    float wide = (0.055 + 0.022 * sin(t * 0.8) + 0.02 * hurt) * sqrt(max(0.0, 1.0 - f.y * f.y / 0.13)), pu = smoothstep(wide + 0.012, wide - 0.008, abs(f.x) + 0.012 * sin(f.y * 40.0) * step(0.02, wide));
    io *= 1.0 - pu; c = mix(c, io * 0.75, ir); glow = io * ir * 0.38 + through() * vec3(0.55, 0.26, 0.14) * (1.0 - ir);
    c = mix(c, vec3(0.05, 0.02, 0.02), smoothstep(0.055, 0.0, abs(q - 0.465)) * 0.65);
    vec3 cor = normalize(vec3(d * 0.35 + e * smoothstep(0.62, 0.30, q) * 1.1, 1.0)); // роговица выпуклая
    c += wet(cor, d, 1.0); glow += vec3(0.95, 1.0, 1.0) * smoothstep(0.955, 0.975, dot(cor, MID)) * smoothstep(0.50, 0.40, q) * 0.85;
    // веки: мясистые, край мокрый
    float ed = (1.0 - lid) * (1.0 - 0.42 * d.x * d.x) * (d.y < 0.0 ? 0.98 : 1.04) + 0.02 * sin(d.x * 17.0 + 2.0), ly = abs(d.y + 0.03), lc = smoothstep(-0.012, 0.012, ly - ed), up = d.y < 0.0 ? 1.0 : 0.0;
    c *= 1.0 - 0.60 * smoothstep(0.30, 0.0, ed - ly) * mix(0.55, 1.0, up);
    vec3 ln = normalize(vec3(d.x * r * r * 1.2, (up > 0.5 ? 1.0 : -1.0) * (0.95 * exp(-(ly - ed) * 9.0) - 0.8 * r * r * r) + 0.16 * sin((ly - ed) * 46.0) * exp(-(ly - ed) * 3.0), 0.8) - vec3(un(b.rg) * 0.22, 0.0));
    float ls = clamp(dot(ln, KEY) / KEY.z, 0.05, 1.7); vec3 lidc = a * vec3(0.90, 0.46, 0.55) * (0.26 + 0.80 * ls) * (1.0 - 0.45 * exp(-abs(ly - ed - 0.10) * 40.0));
    c = mix(c, lidc + vec3(0.5, 0.36, 0.34) * exp(-abs(ly - ed - 0.012) * 90.0) * 0.5, lc); glow *= 1.0 - lc; glow += lc * through() * vec3(0.8, 0.28, 0.26);
    if (lc > 0.5) c += wet(normalize(vec3(ln.xy, 0.9)), d, 1.0);
    c *= 1.0 - 0.75 * smoothstep(0.90, 1.0, r);
    float k = cover(r); lean = mix(n.xy, ln.xy, lc); glow *= k; hue *= k; shine *= k;
    return vec4(c, 1.0) * k;
  }
  // ---- Слизь: нить, капля или слой (v_edge.z = 1: блик — дугой у края). v_edge.xy — от середины к краю, v_col — цвет и плотность. Свет собирается у дальнего края, как в капле воды
  vec4 slime() {
    vec2 d = rim(); float r = length(d), z = sqrt(max(0.0, 1.0 - r * r)); vec3 n = normalize(vec3(d, z + 0.12)), C = v_col.rgb;
    float lens = smoothstep(-0.35, 0.95, dot(d, vec2(0.42, 0.80)) + 0.15 * z), thin = 1.0 - z;
    vec3 c = C * (0.10 + 0.30 * z); float k = cover(r) * v_col.a;
    c += wet(n, d, v_edge.z > 0.5 ? 0.45 : 0.25 + 0.80 * C.g); glow = (C * (0.10 + 0.62 * lens * lens) * (1.0 - 0.8 * smoothstep(0.80, 1.0, r)) + vec3(0.95, 1.0, 0.9) * (v_edge.z > 0.5 ? smoothstep(0.050, 0.010, abs(r - 0.80 + 0.05 * sin(v_uv.x * 0.09))) * smoothstep(0.66, 0.95, dot(d / max(r, 1e-3), vec2(-0.55, -0.835))) * 0.55 : smoothstep(0.90, 0.95, dot(n, MID)) * (0.16 + 0.62 * C.g + 0.55 * C.r * (1.0 - C.g))) + through() * C * 0.6);
    if (v_edge.z > 0.1 && v_edge.z < 0.5) glow += (vec3(0.55, 0.50, 0.46) + 0.4 * C) * smoothstep(0.20, 0.05, abs(r - 0.44 + 0.05 * sin(v_uv.y * 0.17))) * smoothstep(0.10, 0.45, dot(d / max(r, 1e-3), vec2(-0.90, -0.43))) * (0.45 + 0.55 * sin(v_uv.y * 0.083 + v_uv.x * 3.0)) * 0.60; // струя: блик бежит вдоль
    if (v_edge.z > 0.5) glow += C * (0.10 + 0.34 * r * r * r * (1.0 - smoothstep(0.86, 1.0, r)));
    c *= 1.0 - 0.6 * smoothstep(0.78, 1.0, r); lean = n.xy; glow *= k; hue *= k; shine *= k;
    return vec4(c, 0.72 + 0.28 * thin) * k;
  }
  // ---- Зуб и коготь: твёрдые. Эмаль жёлтая, у корня бурая; хитин почти чёрный, с отливом
  vec4 hard(bool claw) {
    vec2 p = v_uv.xy, d = rim(); float r = length(d), root = v_edge.z; vec2 g = un(texture(u_mb, p / 420.0).rg); float a = texture(u_ma, p / 200.0).g;
    vec3 n = normalize(vec3(d * (0.35 + 0.9 * r * r) - g * (claw ? 0.18 : 0.10), 0.85)); float sh = clamp(dot(n, KEY) / KEY.z, 0.10, 1.5);
    vec3 c = claw ? mix(v_col.rgb, v_col.rgb * vec3(3.2, 1.7, 2.6) + 0.02, pw(r, 3.0)) * (0.55 + 0.9 * a) : mix(v_col.rgb, vec3(0.34, 0.20, 0.07), clamp(0.55 * r * r + 0.9 * (0.52 - a) + root * 0.5, 0.0, 0.85));
    c *= 0.30 + 0.75 * sh; c += wet(normalize(vec3(n.xy, 0.95)), d, claw ? 1.25 : 0.9); glow = through() * (claw ? vec3(0.10, 0.03, 0.05) : vec3(0.55, 0.34, 0.16));
    c *= 1.0 - 0.7 * smoothstep(0.80, 1.0, r); float k = cover(r) * v_col.a; lean = n.xy; glow *= k; hue *= k; shine *= k;
    return vec4(c, 1.0) * k;
  }
  // ---- Сосуд: мокрая трубка в плёнке, по ней мелкие сосудики и жирок. v_uv.x — вдоль, v_edge.z — толчок крови
  vec4 vein() {
    vec2 p = v_uv.xy, d = rim(), dx = dFdx(p), dy = dFdy(p); float r = length(d), px = max(length(dx), 1e-4); vec4 b = texture(u_mb, p / vec2(210.0, 150.0)); vec3 a = texture(u_ma, p / vec2(210.0, 150.0)).rgb;
    vec2 g = un(b.rg); g.x += 0.20 * sin(p.x * 0.33 + 5.0 * a.g); g = vec2(dot(g, dx), -dot(g, dy)) / px; // поперечные складки: трубка живая и тянется
    vec3 n = normalize(vec3(d * (0.55 + 0.55 * r * r) - g * 0.30, 0.66)); float sh = clamp(dot(n, KEY) / KEY.z, 0.05, 1.6), fat = smoothstep(0.56, 0.80, a.g) * (1.0 - 0.6 * r);
    vec3 c = v_col.rgb * (0.50 + 1.15 * a.g) * (0.22 + 0.84 * sh); c = mix(c, vec3(0.52, 0.33, 0.24) * (0.30 + 0.72 * sh), 0.42 * fat); c = mix(c, vec3(0.30, 0.02, 0.05) * (0.3 + sh), 0.55 * b.b);
    c += wet(normalize(vec3(d * 0.85 - g * 0.16, 0.85)), d, 0.62); c *= 1.0 - 0.80 * smoothstep(0.52, 1.0, r);
    glow = v_col.rgb * vec3(1.0, 0.35, 0.35) * (v_edge.z * 0.40 * (1.0 - 0.6 * r) + through() * 0.7);
    float k = cover(r); lean = n.xy; glow *= k; hue *= k; shine *= k; return vec4(c, 1.0) * k;
  }
  // ---- Кость: снаружи плотная и гладкая, в середине губчатая, вся в порах; сухая — почти не блестит
  vec4 bone() {
    vec2 p = v_uv.xy, d = rim(); float r = length(d); vec4 b = texture(u_mb, p / 230.0); vec3 a = texture(u_ma, p / 96.0).rgb, old = texture(u_ma, p / 340.0 + 0.4).rgb;
    float shell = smoothstep(0.42, 0.78, r + 0.30 * (old.g - 0.4)), pit = smoothstep(0.36, 0.20, a.g) * (1.0 - 0.85 * shell);
    vec3 n = normalize(vec3(d * (0.12 + 1.2 * r * r * r) - un(b.rg) * mix(0.22, 0.05, shell), 0.9)); float sh = clamp(dot(n, KEY) / KEY.z, 0.08, 1.6);
    vec3 c = mix(v_col.rgb * vec3(0.84, 0.72, 0.52), v_col.rgb, shell); c = mix(c, vec3(0.40, 0.26, 0.12), 0.55 * smoothstep(0.48, 0.20, old.g)); c *= (1.0 - 0.82 * pit) * (0.30 + 0.74 * sh);
    c += v_col.rgb * 0.16 * smoothstep(0.60, 0.80, r) * (1.0 - smoothstep(0.84, 0.95, r)); c += wet(normalize(vec3(n.xy, 1.0)), d, 0.32); glow = through() * vec3(0.52, 0.30, 0.13);
    c *= 1.0 - 0.75 * smoothstep(0.88, 1.0, r); float k = cover(r); lean = n.xy; glow *= k; hue *= k; shine *= k;
    return vec4(c, 1.0) * k;
  }
  // ---- Глист и личинка: белая мокрая кожа в кольцах, сквозь неё темнеет кишка. v_uv.x — вдоль, v_edge.z — длина кольца, px (со знаком минус — плоский:
  // членики с перетяжками); v_col.a — сколько свечения
  vec4 worm() {
    vec2 d = rim(); float r = length(d), L = abs(v_edge.z), flat1 = step(v_edge.z, 0.0), maggot = (1.0 - flat1) * smoothstep(5.0, 5.6, L), u = fract(v_uv.x / L), e = min(u, 1.0 - u), notch = smoothstep(mix(0.16, 0.30, maggot), 0.0, e); // maggot — личинка: кольца толстые, валиками
    vec3 n = normalize(vec3(d * mix(0.9 + 0.5 * r * r, 0.35 + 1.3 * r * r * r, flat1), 0.75)); n = normalize(n + vec3(-d.y, d.x, 0.0) * (u - 0.5) * mix(notch * 0.9, 1.1, maggot)); float sh = clamp(dot(n, KEY) / KEY.z, 0.05, 1.6);
    float gut = exp(-pw(r / mix(0.26, 0.17, flat1), 2.0)) * (0.70 + 0.30 * sin(v_uv.x * 0.23 + 2.0 * sin(v_uv.x * 0.071))), thin = smoothstep(0.35, 0.95, r); vec3 c = mix(v_col.rgb, v_col.rgb * vec3(0.66, 0.46, 0.42), gut * 0.46) * (0.60 + 0.80 * sh); c = mix(c, vec3(0.60, 0.42, 0.40) * (0.3 + 0.5 * sh), thin * 0.35); c = mix(c, c * vec3(0.72, 0.60, 0.58), notch * mix(0.28, 0.72, max(flat1, maggot))); // молочная, по краю просвечивает
    if (flat1 > 0.5) c = mix(c, v_col.rgb * vec3(0.86, 0.72, 0.60) * (0.3 + 0.6 * sh), smoothstep(0.20, 0.10, length(vec2((u - 0.5) * L / 9.0, r - 0.52)))); // на члениках — крапинки
    c += wet(normalize(vec3(d * 0.9, 0.8)), d, 0.85); c *= 1.0 - 0.65 * smoothstep(0.70, 1.0, r); glow = v_col.rgb * v_col.a * (1.0 - 0.6 * r) + through() * vec3(0.9, 0.45, 0.36) * 0.9;
    float k = cover(r); lean = n.xy; glow *= k; hue *= k; shine *= k; return vec4(c, 1.0) * k;
  }
  // ---- Лёгкое: гроздья пузырьков (тот же лист, что и стена). v_edge.z — вдох или вспышка от удара: пузырьки светятся изнутри
  vec4 lung() {
    vec2 p = v_uv.xy, d = rim(), dx = dFdx(p), dy = dFdy(p); float r = length(d), px = max(length(dx), 1e-4), hurt = v_col.a, lit = v_edge.z; vec3 a; vec4 b;
    if (u_walls > 0.5) { a = texture(u_wa, vec3(p / 300.0, 2.0)).rgb; b = texture(u_wb, vec3(p / 300.0, 2.0)); } else { a = texture(u_ma, p / 250.0).rgb; b = texture(u_mb, p / 250.0); b.a = 0.4; }
    vec2 g = un(b.rg) * (0.75 + 0.35 * lit); g = vec2(dot(g, dx), -dot(g, dy)) / px; vec2 w = d - v_lit.yz / 7.0; float hole = hurt > 0.0 ? smoothstep(-0.02, 0.08, hurt * 0.52 - length(w) - 0.25 * (a.g - 0.4)) : 0.0;
    vec3 n = normalize(vec3(d * (0.22 + 1.6 * r * r * r) - g * 0.62, 0.85)); float sh = clamp(dot(n, KEY) / KEY.z, 0.05, 1.7); vec3 c = mix(a, vec3(lum(a)) * vec3(1.25, 0.88, 1.0), 0.30) * v_col.rgb * 1.20 * (0.26 + 0.80 * sh); c = mix(c, vec3(0.060, 0.010, 0.030), hole * 0.9);
    glow = vec3(0.16, 0.62, 1.0) * (b.a * (0.05 + 1.05 * lit) + 0.10 * lit * (1.0 - r)) * (1.0 - hole) * (0.5 + a.g) + vec3(0.5, 0.9, 1.0) * b.a * b.a * lit * lit * 0.20 + vec3(0.35, 0.03, 0.05) * hole * 0.3 + through() * (v_col.rgb + 0.1);
    c += wet(normalize(vec3(d * (0.3 + r * r) - g * 0.25, 1.0)), d, 0.8); c *= 1.0 - 0.75 * smoothstep(0.86, 1.0, r); float k = cover(r); lean = n.xy; glow *= k; hue *= k; shine *= k; return vec4(c, 1.0) * k;
  }
  // ---- Рана (gore.js). v_uv.xy — точка органа, v_col.xy — она же на листе полей, v_edge.xy — px на точку поля, v_col.z — удар сердца; v_edge.z — насколько подсохла вся разом, +2 — рана на стене: она глубже, край светлее. Край рваный и вывернут,
  // за ним обрыв — туда падает тень, — в глубине мокрое мясо, внизу стоит кровь или кислота. Старая рана темнеет и подсыхает, личинка затягивает её плёнкой
  float below(vec2 q) { return texture(u_sore, q).r * 80.0 - 48.0; }
  vec4 gore() {
    vec2 p = v_uv.xy, q = v_col.xy, dx = dFdx(p), dy = dFdy(p), e = 1.0 / (v_edge.xy * vec2(320.0, 640.0)); float px = max(length(dx), 1e-4), t = u_time; vec4 F = texture(u_sore, q); float d0 = F.r * 80.0 - 48.0; if (d0 < -40.0) return vec4(0.0); float wall = step(1.5, v_edge.z), dry = v_edge.z - 2.0 * wall;
    vec3 a; vec4 b; if (u_walls > 0.5) { float lod = log2(px * 1.28); a = textureLod(u_wa, vec3(p / 400.0, 3.0), lod).rgb; b = textureLod(u_wb, vec3(p / 400.0, 3.0), lod); } else { a = texture(u_ma, p / 210.0).rgb * vec3(1.1, 0.5, 0.45); b = texture(u_mb, p / 210.0); b.b = a.g * 1.6; }
    vec2 up = vec2(below(q + vec2(5.0 * e.x, 0.0)) - d0, below(q + vec2(0.0, 5.0 * e.y)) - d0) / 5.0; float gl = length(up); up *= min(1.0, 1.0 / max(gl, 0.2)); // внутрь раны
    float rag = b.b - 0.5, d = d0 + 42.0 * rag * smoothstep(30.0, 8.0, d0) + 3.0 * (a.g - 0.25), fresh = F.g * (1.0 - dry), acid = F.b, film = F.a * smoothstep(0.25, 0.75, F.a + 0.5 * rag);
    float rise = smoothstep(-19.0, -11.0, d) * (1.0 - smoothstep(-9.0, -5.0, d)), drop = smoothstep(-6.0, 0.0, d) * (1.0 - smoothstep(8.0, 26.0, d)), in1 = smoothstep(-2.0, 4.0, d), deep = smoothstep(0.0, 24.0, d), pit = wall * smoothstep(1.0, 24.0, d + 12.0 * rag);
    vec2 g = un(b.rg) * mix(0.45, 0.95, in1), s = -up * rise * 1.30 + up * drop * 1.70; vec2 k0 = s - g; k0 = vec2(dot(k0, dx), -dot(k0, dy)) / px; k0 *= 1.0 - 0.6 * film;
    vec3 n = normalize(vec3(k0, 0.85)); float sh = clamp(dot(n, KEY) / KEY.z, 0.04, 1.9);
    float dusk = 0.0, pool = 0.0, brim = 0.0; if (in1 > 0.0) { dusk = in1 * smoothstep(6.0, -10.0, below(q + vec2(-0.5, -0.86) * 21.0 * e) + 30.0 * rag); float lower = below(q + vec2(0.0, 15.0) * e) + 36.0 * rag + 1.5 * sin(p.x * 0.13 + t * 1.1); pool = in1 * smoothstep(5.0, 1.0, lower) * (0.35 + 0.65 * fresh); brim = in1 * smoothstep(8.0, 5.0, lower) * smoothstep(1.5, 4.5, lower); }
    // край — кожа органа, дальше сырое мясо; подсохшее — бурое
    vec3 raw = a * mix(vec3(0.50, 0.34, 0.33), vec3(1.05, 0.55, 0.52), fresh), skin = mix(vec3(0.62, 0.29, 0.36), vec3(0.86, 0.17, 0.16), smoothstep(-12.0, -2.0, d)) * (0.50 + 1.1 * a.g) * mix(0.66, 1.0, fresh) * (1.0 + 0.34 * wall);
    vec3 c = mix(skin, raw * mix(1.05, 0.30, deep), in1); c *= (0.20 + 0.95 * sh) * (1.0 - 0.82 * dusk);
    c *= 1.0 - 0.66 * pit; float vat = acid * smoothstep(0.30, 0.55, acid + 0.9 * rag); vec3 sea = mix(vec3(0.150, 0.002, 0.005), vec3(0.06, 0.15, 0.015), vat); c = mix(c, sea * (0.5 + 0.8 * sh), 0.88 * pool); c = mix(c, c * vec3(0.55, 0.85, 0.30) + vec3(0.02, 0.05, 0.0), 0.6 * vat * in1 * (1.0 - pool));
    c = mix(c, (vec3(0.50, 0.40, 0.33) * (0.5 + 0.9 * abs(rag)) + vec3(0.22, 0.03, 0.03) * smoothstep(0.10, 0.0, abs(rag))) * (0.30 + 0.75 * sh), 0.85 * film * in1);
    float slick = mix(0.30, 1.0, fresh) * (1.0 - 0.7 * dusk) * (1.0 - 0.55 * deep * (1.0 - pool)) * (1.0 - 0.45 * pit) + 0.9 * film; vec2 flatter = k0 * mix(0.55, 0.16, pool) + 0.10 * pool * vec2(sin(p.x * 0.21 + t * 1.7), cos(p.y * 0.19 - t * 1.3)); c += wet(normalize(vec3(flatter, 1.0)), vec2(0.0), slick);
    c += vec3(0.55, 0.42, 0.40) * brim * fresh * (0.25 + 0.75 * smoothstep(0.0, 0.25, rag)) * 0.55 + vec3(0.30, 0.13, 0.14) * rise * pw(max(dot(n, MID), 0.0), 9.0) * (0.4 + fresh);
    c /= 1.0 + 1.1 * wall * max(lum(c) - 0.16, 0.0); // у вспышки и лампы светлый край не выгорает
    float beat = v_col.z * fresh; glow = (vec3(0.34, 0.012, 0.010) * (0.10 + 0.55 * beat) * in1 * (1.0 - deep * 0.5) + GOO * vat * (0.34 * pool + 0.05 * in1) * (0.5 + 0.5 * fresh)) * (1.0 - film) + through() * mix(vec3(0.5, 0.2, 0.2), vec3(0.8, 0.14, 0.12), in1) * (1.0 - 0.5 * deep) * (1.0 - 0.5 * pit);
    float body = smoothstep(-19.5, -15.5, d), halo = mix(0.62, 0.80, wall) * smoothstep(-38.0, -16.0, d0 + 16.0 * rag) * mix(0.45 + 0.55 * fresh, 1.0, wall), k = max(body, halo) * v_col.a; c = mix(vec3(0.050, 0.004, 0.007), c, body); glow *= body; hue *= body; shine *= body; lean = n.xy * body; glow *= k; hue *= k; shine *= k; return vec4(c, 1.0) * k;
  }
  // ---- Ткань между клетками: её почти всю закрывают клетки, поэтому она простая
  vec4 web() { vec3 a = texture(u_ma, v_uv.xy / 250.0).rgb; return vec4(a * a * v_col.rgb * 2.4 + vec3(0.030, 0.008, 0.016), 1.0); }
  vec4 piece(float m) {
    if (m < 1000.5) return flesh(0.0);
    if (m < 1002.5) return sac(m > 1001.5);
    if (m < 1003.5) return eye();
    if (m < 1004.5) return slime();
    if (m < 1006.5) return hard(m > 1005.5);
    if (m < 1007.5) return web();
    if (m < 1008.5) return bone();
    if (m < 1010.5) return flesh(m - 1008.0);
    if (m < 1011.5) return vein();
    return m < 1012.5 ? worm() : m < 1013.5 ? lung() : gore();
  }
  vec4 organ(float m) { vec4 c = piece(m); if (u_gi < 0.5) { c.rgb *= 0.55; glow *= 0.8; } return c; }`;

  // ---- Корпус ----
  const VS_HULL = `#version 300 es
  layout(location=0) in vec2 a_p;
  uniform vec4 u_view, u_box; uniform vec2 u_shake; out vec2 v_p;
  void main() { vec2 q = mix(u_box.xy, u_box.zw, a_p * 0.5 + 0.5); v_p = q; gl_Position = vec4((q + u_shake * 0.65) * u_view.xy + u_view.zw, 0.0, 1.0); }`;
  const FS_HULL = `#version 300 es
  precision highp float;
  in vec2 v_p; out vec4 o;
  uniform sampler2D u_ma, u_mb, u_light, u_glow;
  uniform vec2 u_res, u_vy; uniform vec3 u_amb, u_skin; uniform float u_time, u_gi, u_gloss, u_won, u_dark, u_solo; uniform vec4 u_shore[16];
  uniform vec4 u_ship; // сдвиг корабля, верх, низ, жив ли
  uniform vec3 u_ball[3]; uniform vec3 u_pulse; // мячи: x, y, сила; тревога, стук сердца, вдох −1…1
  uniform mediump sampler2DArray u_wa, u_wb; uniform float u_walls; // стены: 0 — желудок, 1 — кладка, 2 — лёгкие; приехали ли
  uniform vec2 u_zone[7]; // части тела снизу вверх: верхняя граница (в координатах корабля) и что это — ZONES в body.js
  uniform sampler2D u_stain; uniform float u_stained; // потёки на стене (gore.js): кровь, кислота, сырость
  uniform vec4 u_cramp; // спазм: высота горба на экране, его размах (знак — с какой стороны), насколько напряжены стены, как светятся лёгкие
  const vec4 TINT[6] = vec4[6](vec4(1.0, 1.0, 1.0, 0.0), vec4(1.75, 1.34, 0.46, 0.62), vec4(0.62, 0.40, 0.40, 0.25), vec4(0.80, 0.86, 1.30, 0.45), vec4(1.9, 0.30, 0.26, 0.55), vec4(0.98, 0.94, 1.95, 0.78)); // во что перекрашены стены и насколько
  const float DIM[6] = float[6](1.0, 0.92, 0.58, 0.95, 0.90, 0.90);
  const vec3 GLOW[6] = vec3[6](vec3(0.34, 0.95, 0.12), vec3(0.80, 0.86, 0.06), vec3(1.0, 0.46, 0.10), vec3(0.20, 0.70, 1.0), vec3(1.0, 0.16, 0.08), vec3(0.30, 0.46, 1.0));
  const vec3 GOO = vec3(0.34, 0.95, 0.12), KEY = vec3(-0.447, -0.745, 0.496), MID = vec3(-0.258, -0.431, 0.864);
  float lum(vec3 c) { return dot(c, vec3(0.3, 0.5, 0.2)); }
  float hm(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  vec2 un(vec2 v) { v = v * 2.0 - 1.0; return v / sqrt(max(1.0 - v * v, 0.03)); }
  float pw(float x, float y) { return pow(max(x, 1e-5), y); } // синус на телефоне бывает чуть меньше −1, а степень от отрицательного — не число: оно расползлось бы чёрным на весь экран
  float shoreN(int i) { i = clamp(i, 0, 63); return u_shore[i >> 2][i & 3]; }
  float shoreAt(float x) { float f = clamp((x - 16.0) / 688.0, 0.0, 1.0) * 63.0; int i = int(f); return mix(shoreN(i), shoreN(i + 1), smoothstep(0.0, 1.0, f - float(i))); }
  // Ткань части k в точке uv; мелкий рельеф поверх крупного листа берём с главного
  void wall(float k, vec2 uv, float lod, out vec3 a, out vec4 b) { // lod — во сколько раз (log2) точка экрана крупнее точки листа в ${N}
    if (u_walls > 0.5 && k > 0.5 && k < 3.5) { vec3 c = vec3(uv, k - 1.0); a = textureLod(u_wa, c, lod - 1.0).rgb; b = textureLod(u_wb, c, lod - 1.0); b.rg += (textureLod(u_mb, uv * 3.0 + 0.3, lod + 1.58).rg - 0.5) * 0.16; }
    else { a = textureLod(u_ma, uv, lod).rgb; b = textureLod(u_mb, uv, lod); }
  }
  void main() {
    vec2 p = v_p, q = vec2(p.x, p.y - u_ship.x); float t = u_time, live = u_ship.w, alarm = u_pulse.x, br = u_pulse.z;
    // горб: стенка вздулась сбоку. Круглый, ткань на нём натянута, за ним тень
    float side = sign(u_cramp.y), reach = abs(u_cramp.y) * exp(-pw(abs(p.y - u_cramp.x) / 150.0, 2.4)), far = side < 0.0 ? 720.0 - p.x : p.x, hump = 0.0, dusk = 0.0; vec2 bulge = vec2(0.0);
    if (reach > 1.0) { float d = far / reach; if (d < 1.0) { hump = sqrt(max(1.0 - d * d, 0.0)); bulge = vec2(side * min(d / max(hump, 0.26), 2.6) * 0.85, clamp((p.y - u_cramp.x) / 150.0, -1.0, 1.0) * 0.60) * min(reach / 60.0, 1.0); } dusk = exp(-max(d - 1.0, 0.0) * reach / 34.0) * step(1.0, d) * min(reach / 50.0, 1.0); }
    // край: наплывы мяса, сверху и снизу
    float lob = 0.55 * sin(p.x * 0.031 + 1.0) + 0.34 * sin(p.x * 0.077 + 0.4) + 0.10 * sin(p.x * 0.17 + 2.0) + 0.5 * pw(0.5 + 0.5 * sin(p.x * 0.021 + 2.2), 6.0), low = u_ship.z - 12.0 + 9.0 * lob + 2.0 * br * sin(p.x * 0.02 + t * 0.4), top = u_ship.y + 46.0 * smoothstep(120.0, 250.0, abs(p.x - 360.0)) + 9.0 * lob, db = low - p.y, dt = p.y - top;
    float cut = clamp(0.5 + db / max(fwidth(db), 1e-3), 0.0, 1.0) * clamp(0.5 + dt / max(fwidth(dt), 1e-3), 0.0, 1.0);
    if (cut <= 0.0) discard;
    vec2 uv = q / ${P}.0 + 0.0050 * vec2(sin(q.y * 0.013 + t * 0.55) + 0.5 * sin(q.y * 0.031 - t * 0.9), cos(q.x * 0.015 + t * 0.65)) + 0.0035 * br * sin(vec2(q.y, q.x) * 0.024); // ткань ходит
    uv.x -= side * hump * reach * 0.00042 * (1.0 + 0.6 * hump);
    // где мы: граница частей неровная, в полосе у неё видны обе ткани — из какой бугор выше, та и сверху
    float kA = 0.0, kB = 0.0, w = 0.0, rag = 15.0 * sin(q.x * 0.024 + 1.3) + 9.0 * sin(q.x * 0.061 + 0.6) + 5.0 * sin(q.x * 0.13);
    for (int i = 0; i < 7; i++) { float d = q.y - u_zone[i].x + rag; if (d > -34.0 || i == 6) { kA = u_zone[i].y; if (d < 34.0 && i < 6) { kB = u_zone[i + 1].y; w = 0.5 - d / 68.0; } break; } }
    float lod = log2(max(length(fwidth(uv)) * ${N * 0.7}, 1e-4)); vec3 a; vec4 b; wall(kA, uv, lod, a, b);
    vec4 dye = TINT[int(kA)]; float dim = DIM[int(kA)]; vec3 lum1 = GLOW[int(kA)]; float kG = kA;
    if (w > 0.0) { vec3 a2; vec4 b2; wall(kB, uv + 0.37, lod, a2, b2); w = smoothstep(0.35, 0.65, w + 0.5 * (lum(a2) - lum(a))); a = mix(a, a2, w) * (1.0 - 1.2 * w * (1.0 - w)); b = mix(b, b2, step(0.5, w)); dye = mix(dye, TINT[int(kB)], w); dim = mix(dim, DIM[int(kB)], w); lum1 = mix(lum1, GLOW[int(kB)], w); kG = w > 0.5 ? kB : kA; }
    vec2 g = un(b.rg) * (0.92 + (kG > 2.5 && kG < 3.5 ? 0.40 : 0.16) * br) * (1.0 - 0.45 * hump) - bulge, s = un(texture(u_mb, q / 560.0 - vec2(0.21, t * 0.013)).rg);
    float e0 = clamp(1.0 - db / 34.0, 0.0, 1.0), e1 = clamp(1.0 - dt / 26.0, 0.0, 1.0); vec2 lip = vec2(0.0, e0 * e0 * 1.7 - e1 * e1 * 1.5);
    vec3 n = normalize(vec3(lip - g * 0.80, 1.0)), f = normalize(vec3(lip * 0.9 - g * 0.26 - s * 0.30, 1.0));
    float sh = clamp(dot(n, KEY) / KEY.z, 0.05, 1.8), goo = b.a, vn = b.b;
    vec3 alb = a * a * u_skin * (0.34 + 0.72 * sh), em = vec3(0.0), C = mix(lum1, vec3(1.0, 0.16, 0.08), alarm * (0.5 + 0.5 * sin(t * 7.0)));
    alb = mix(alb, lum(alb) * dye.rgb, dye.a) * dim * (1.0 + 0.65 * hump); alb *= 1.0 - 0.86 * dusk; em += vec3(1.0, 0.74, 0.60) * pw(max(hump, 0.0), 3.0) * smoothstep(0.55, 0.95, hump) * smoothstep(0.52, 0.72, a.g + 0.10 * sin(q.y * 0.21)) * 0.10 * min(reach / 60.0, 1.0); alb = mix(alb, alb * vec3(1.15, 0.72, 0.66), 0.5 * u_cramp.z);
    alb *= 0.95 + 0.20 * sin(q.x * 0.0071 + 2.0 * sin(q.y * 0.0043)) * sin(q.y * 0.0062 + 1.3);
    // потёки: кровь затекает в складки, кислота разъедает
    float damp = 0.0; if (u_stained > 0.5) { vec4 st = texture(u_stain, vec2((p.x - 16.0) / 688.0, q.y / 1024.0)); float low = (0.40 - a.g) * 0.55, bl = smoothstep(0.24, 0.50, st.r + low * smoothstep(0.02, 0.2, st.r)), ac = smoothstep(0.24, 0.50, st.g + low * smoothstep(0.02, 0.2, st.g)); damp = max(bl, ac) * st.b;
      alb = mix(alb, (alb * vec3(0.55, 0.06, 0.05) + mix(vec3(0.016, 0.001, 0.002), vec3(0.105, 0.002, 0.004), st.b)) * (0.45 + 0.65 * sh), 0.92 * bl); alb = mix(alb, alb * 0.30 + vec3(0.030, 0.075, 0.006) * (0.4 + 0.6 * sh), 0.85 * ac); em += vec3(0.34, 0.95, 0.12) * ac * (0.03 + 0.16 * st.b) * live; }
    // кровь толчками бежит по сосудам
    float run = pw(0.5 + 0.5 * sin(q.y * 0.030 + 2.2 * sin(q.x * 0.011) - t * (2.0 + 3.0 * alarm)), 7.0);
    em += (vec3(0.60, 0.05, 0.05) * (0.10 + 0.60 * u_pulse.y) + C * 0.42 * run) * vn * (1.0 - step(0.02, goo)) * 0.55 * live;
    bool egg = kG > 1.5 && kG < 2.5, air = kG > 2.5 && kG < 3.5;
    if (goo > 0.015 && (egg || air)) { // яйцо просвечивает янтарём, пузырёк лёгкого вспыхивает на вдохе
      float wave = egg ? 0.30 + 0.16 * sin(q.x * 0.021 + 1.7 * sin(q.y * 0.017) + t * 1.3) + 0.24 * u_pulse.y : 0.10 + u_cramp.w * smoothstep(-0.5, 1.0, br - 0.5 + 0.55 * sin(q.x * 0.013 + 2.0 * sin(q.y * 0.011) + t * 0.4)), lens = smoothstep(-0.6, 1.0, dot(-g, vec2(0.45, 0.80)) * 0.7 + 0.2);
      em += C * goo * wave * (egg ? 0.22 + 0.55 * lens : 0.50 * goo) * (0.25 + 0.75 * live) * (egg ? a * 1.6 + 0.10 : vec3(0.8)); if (egg) em += vec3(1.0, 0.86, 0.66) * smoothstep(0.970, 0.999, dot(normalize(vec3(-g, 1.0)), MID)) * 0.16;
    } else if (goo > 0.015) { // волдырь: внутри кипит
      float lens = smoothstep(-0.2, 1.0, dot(-g, vec2(0.45, 0.80)) * 0.85 + goo * 0.30), liq = 0.020 + 0.55 * lens * lens * goo + 0.05 * goo, sk = 0.0;
      for (float i = 0.0; i < 2.0; i++) { float x = (floor(q.x / 15.0) + 0.5) * 15.0, hx = hm(vec2(x, i * 7.0)), y = mod(q.y + t * (16.0 + 22.0 * hx) + hx * 90.0, 52.0) - 26.0, rb = 2.2 + 3.6 * hx; vec2 v = vec2(q.x - x + 4.0 * sin(t * 2.0 + hx * 9.0 + q.y * 0.02) + i * 7.0 - 3.5, y); float l = length(v) / rb; sk += smoothstep(0.30, 0.0, abs(l - 0.85)) * 0.55 + smoothstep(0.34, 0.12, length(v / rb + vec2(0.32, 0.40))); }
      alb = mix(alb, vec3(0.02, 0.035, 0.008), smoothstep(0.0, 0.12, goo)); em += C * (liq * (0.75 + 0.5 * a.g) + sk * 0.22 * smoothstep(0.1, 0.5, goo)) * (0.25 + 0.75 * live);
      f = normalize(vec3(lip * 0.9 - g * 0.60, 1.0)); em += vec3(0.80, 1.0, 0.80) * smoothstep(0.955, 0.985, dot(normalize(vec3(-g, 1.0)), MID)) * 0.42 * goo;
    }
    // мяч просвечивает тонкую ткань
    for (int i = 0; i < 3; i++) if (u_ball[i].z > 0.0) { float D = length(p - u_ball[i].xy); if (D < 240.0) em += u_ball[i].z * a * vec3(exp(-D / 60.0), 0.40 * exp(-D / 42.0), 0.36 * exp(-D / 36.0)) * (0.30 + 0.75 * sh) * (1.0 - 0.5 * vn) * 0.80; }
    vec2 fc = gl_FragCoord.xy / u_res; fc.y = fc.y * u_vy.x + u_vy.y;
    vec3 col, L = vec3(0.55);
    if (u_gi > 0.5) {
      vec2 e = 4.0 / vec2(textureSize(u_light, 0)), uvL = clamp(fc, vec2(0.0), vec2(1.0));
      vec3 c0 = textureLod(u_light, uvL, 0.0).rgb; float l0 = lum(c0), lx = lum(textureLod(u_light, uvL + vec2(e.x, 0.0), 0.0).rgb) - l0, ly = l0 - lum(textureLod(u_light, uvL + vec2(0.0, e.y), 0.0).rgb); vec2 gd = vec2(lx, ly); // куда светлее (y вниз)
      float gm = length(gd); L = c0 * (1.0 + (gm > 1e-6 ? 1.1 * dot(n.xy, gd / gm) * clamp(gm / (l0 + 0.03) * 5.0, 0.0, 1.0) : 0.0)); L = (u_amb * 1.3 + L) ; L /= 1.0 + 0.16 * L;
      float mx = max(L.r, max(L.g, L.b)); L *= mix(1.0, 1.15 * (1.0 - exp(-mx * 0.75)) / max(mx, 1e-4), u_solo); // одни прожекторы — ярче, но добела не выгорает
    }
    col = alb * L * 1.05;
    // мокрая плёнка: отражает лампы, мяч, жижу и небо у нижнего края
    float fe = 1.0 - f.z, sp = max(dot(f, MID), 0.0), wl = 0.35 + 0.65 * min(lum(L), 1.0);
    col += (vec3(0.20, 0.25, 0.27) * fe * fe * smoothstep(-0.3, 0.8, -f.y) + vec3(0.50, 0.58, 0.50) * pw(sp, 26.0) * (0.045 + 0.10 * damp) + vec3(0.9, 1.0, 0.9) * pw(sp, 140.0) * (0.26 + 0.5 * damp)) * wl;
    if (u_gloss > 0.0) { vec3 m = texture(u_glow, gl_FragCoord.xy / u_res + vec2(f.x * 120.0 / 720.0, -f.y * 120.0 / (960.0 * u_vy.x))).rgb; m = m * smoothstep(0.5, 1.6, max(m.r, max(m.g, m.b))) * (0.10 + 2.2 * fe) * 0.55; col += m / (1.0 + lum(m)); } // отражает прошлый кадр: без предела разгоралось бы само от себя
    col += vec3(0.10, 0.20, 0.30) * e0 * e0 * smoothstep(0.35, 1.0, f.y) * 0.9; // снизу подсвечивает море
    col *= 1.0 - 0.55 * smoothstep(7.0, 0.0, db); col *= mix(0.55, 1.0, live) * (1.0 - 0.55 * u_dark);
    col += em;
    if (u_won > 0.5) { float d = p.y - shoreAt(p.x); if (d > -1.0) { float k = smoothstep(-1.0, 1.0, d); col = mix(col, col * exp(-vec3(0.020, 0.008, 0.006) * d) * vec3(0.5, 0.8, 0.9), k); cut *= 1.0 - k * (0.35 + 0.65 * smoothstep(0.0, 260.0, d)); } }
    o = vec4(clamp(col, 0.0, 30.0), 1.0) * cut;
  }`;

  // Четыре четверти файла → два листа с мипмапами: краска; наклон, кровь, жижа
  const FS_PACK = `#version 300 es
  precision highp float; uniform sampler2D u_p; uniform int u_k, u_raw; uniform ivec2 u_o; out vec4 o; // u_o — откуда в файле и сколько точек в четверти
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy) + ivec2(u_o.x, 0), e = ivec2(u_o.y, 0); // строки картинки — сверху вниз, и на листе тоже
    if (u_k == 0) { o = vec4(texelFetch(u_p, p, 0).rgb, 1.0); return; }
    if (u_raw == 1) { o = vec4(texelFetch(u_p, p + e.xy, 0).g, texelFetch(u_p, p + e.yx, 0).g, texelFetch(u_p, p + e.xx, 0).g, 0.0); return; } // рана: в маске — «рваность» края
    float m = texelFetch(u_p, p + e.xx, 0).g, near = m; for (int i = 0; i < 4; i++) { ivec2 o = ivec2(i < 2 ? i * 4 - 2 : 0, i < 2 ? 0 : i * 4 - 10), c = (ivec2(gl_FragCoord.xy) + o + e.xx) % e.x; near = max(near, texelFetch(u_p, c + ivec2(u_o.x, 0) + e.xx, 0).g); } // у края волдыря крови нет: иначе по нему шёл тёмный пунктир
    o = vec4(texelFetch(u_p, p + e.xy, 0).g, texelFetch(u_p, p + e.yx, 0).g, clamp(m / 0.46, 0.0, 1.0) * step(near, 0.53), smoothstep(0.53, 0.60, m) * clamp((m - 0.53) / 0.45, 0.06, 1.0));
  }`;

  const files = {}, get = name => files[name] || (files[name] = fetch(name).then(r => { if (!r.ok) throw new Error(name + ' ' + r.status); return r.blob(); }).catch(e => { delete files[name]; throw e; }));
  Q.fetch = () => get(FILE);
  // vs, fs — главная программа игры в варианте MEAT
  Q.painter = function (gl, program, make, full, VS_FULL, vs, fs) {
    const pMeat = program(vs, fs, true), pHull = program(VS_HULL, FS_HULL, true), pPack = program(VS_FULL, FS_PACK, true), all = [pMeat, pHull, pPack], tex = [], walls = []; let asked = 0;
    const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
    const A = { meat: pMeat, fetch: Q.fetch, build: now => make(all, now), share: () => 0.7 * make(all).share + 0.3 * (tex.length ? 1 : 0) };
    const aniso = () => gl.getExtension('EXT_texture_filter_anisotropic'), draft = img => { const p = gl.createTexture(); bind(0, p); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, img); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL); img.close(); return p; };
    const open = async name => createImageBitmap(await get(name), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    // Два листа с мипмапами из файла p: в каждом count слоёв по size точек; array — слоями, иначе просто текстура
    function unpack(p, size, count, array) {
      const fb = gl.createFramebuffer(), T = array ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, an = aniso(), out = [];
      for (const k of [0, 1]) {
        const t = out[k] = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(T, t); gl.texStorage3D && array ? gl.texStorage3D(T, Math.log2(size) + 1, gl.RGBA8, size, size, count) : gl.texImage2D(T, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        for (const [a, v] of [[gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(T, a, v);
        if (an) gl.texParameterf(T, an.TEXTURE_MAX_ANISOTROPY_EXT, 2);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, size, size); gl.disable(gl.BLEND); gl.useProgram(pPack.p); gl.uniform1i(pPack.u.u_p, 0); gl.uniform1i(pPack.u.u_k, k);
        for (let i = 0; i < count; i++) { if (array) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, i); else gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); bind(0, p); gl.uniform2i(pPack.u.u_o, i * size * 2, size); gl.uniform1i(pPack.u.u_raw, i === 3 ? 1 : 0); full(); }
        gl.bindTexture(T, t); gl.generateMipmap(T); if (array) gl.bindTexture(T, null);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteTexture(p); bind(0, null); return out;
    }
    A.load = async () => { const ready = A.build(true), img = await open(FILE); await ready; if (gl.isContextLost()) throw new Error('context'); tex.push(...unpack(draft(img), N, 1)); };
    // Стены тела — отдельно: нужны, когда живой корабль уже на экране. Не приехали — стоит главный лист в тех же оттенках
    A.walls = () => { if (asked++) return; open(WALLS).then(img => { if (!gl.isContextLost()) walls.push(...unpack(draft(img), E, 4, true)); }).catch(e => { console.warn('No walls of the body:', e.message); }); };
    A.walled = () => walls.length > 0;
    let blank = null; const empty = () => { if (!blank) { blank = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, blank); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); } return blank; };
    // Поля ран — листом 4 × 8, карта потёков; обе меняются на ходу
    AK.Gore.gen = (AK.Gore.gen || 0) + 1; // новый холст — поля прислать заново
    const live = {}, board = (name, w, h) => { const t = live[name] = gl.createTexture(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(w * h * 4)); for (const [a, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, a, v); };
    A.paint = (name, x, y, w, h, px) => { const G = AK.Gore; if (!live[name]) board(name, ...(name === 'sore' ? [G.T * 4, G.T * G.ROWS] : [G.W, G.H])); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, live[name]); gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindTexture(gl.TEXTURE_2D, live.sore || null); };
    A.hang = u => { gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, live.sore || null); gl.uniform1i(u.u_sore, 15); bind(8, tex[0]); bind(9, tex[1]); gl.uniform1i(u.u_ma, 8); gl.uniform1i(u.u_mb, 9); for (const k of [0, 1]) { gl.activeTexture(gl.TEXTURE10 + k); gl.bindTexture(gl.TEXTURE_2D_ARRAY, walls[k] || empty()); } gl.uniform1i(u.u_wa, 10); gl.uniform1i(u.u_wb, 11); gl.uniform1f(u.u_walls, walls.length ? 1 : 0); };
    // Корпус e: { scroll, top, bot, live, alarm, beat, breath, skin, balls, time, zones, cramp }; set(u) — общие параметры кадра
    A.hull = (e, view, shake, set) => {
      const u = pHull.u; gl.useProgram(pHull.p); set(u); A.hang(u); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, live.stain || null); gl.uniform1i(u.u_stain, 15); gl.uniform1f(u.u_stained, e.stained && live.stain ? 1 : 0); gl.uniform4fv(u.u_view, view); gl.uniform2f(u.u_shake, -shake[0], -shake[1]);
      gl.uniform4f(u.u_box, -20, Math.max(-420, e.top - 30), 740, e.bot + 30); gl.uniform4f(u.u_ship, e.scroll, e.top, e.bot, e.live ? 1 : 0); gl.uniform3fv(u.u_skin, e.skin); gl.uniform3f(u.u_pulse, e.alarm, e.beat, e.breath); gl.uniform1f(u.u_time, e.time); gl.uniform3fv(u.u_ball, e.balls); gl.uniform2fv(u.u_zone, e.zones); gl.uniform4fv(u.u_cramp, e.cramp);
      full(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, live.sore || null);
    };
    return A;
  };
})(window.AK);
