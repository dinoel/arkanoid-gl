'use strict';
// Глыба из головоломки «Жеода» на видеокарте. Камень и статуя сняты заранее (tools/geode): краска отдельно, свет отдельно —
// насколько яркой точка выходит при свете слева, справа, сверху и снизу и при рассеянном. Игра складывает эти снимки по своим
// лампам, мячам и взрывам, поэтому рельеф освещён тем, что светит на поле сейчас.
//   Слой камня рисуется одной картинкой, а какие куски на месте, треснули, светятся или падают, знает маленькая таблица
//   (state): номер куска под точкой — в карте id. Падающая доля — та же картинка, повёрнутая и урезанная до своих кусков.
//   Толщина. Точка мимо камня смотрит «вглубь»: за каждым шагом картинка чуть меньше, и если там есть камень — видна стенка.
//   Наросшее. Чёрное стекло и пемза — тот же камень в другой краске, а тонкие кристаллы — отдельная картинка: в ней записано,
//     какая игла когда выросла. Мурена, руда, малёк, чернила и водопад — вторая программа (FS_LIFE) с тем же светом.
//   Лучи. Вокруг статуи считается, сколько света доходит от неё сквозь проломы (rays), — маленькой картинкой раз в кадр.
(function (AK) {
  const { H } = AK, ART = AK.GeodeArt, Q = AK.GeodeGL = {};
  const DIR = 'art/geode/', FILES = ['skin.webp', 'skin-light.webp', 'core.webp', 'core-light.webp', 'horse.webp', 'horse-light.webp', 'glow.webp', 'field.webp', 'id.png', 'roots.webp', 'roots-light.webp', 'roots-id.png', 'beast.webp', 'beast-light.webp', 'frost.webp', 'frost-light.webp', 'frost-born.webp', 'fry.webp'];
  const FL = 12, MAX = 6000;                    // чисел на вершину и вершин за раз
  const RS = 940, RX0 = ART.statue[0] - RS / 2, RY0 = ART.statue[1] - RS / 2; // область лучей вокруг статуи, px поля
  const MASK = 160, RAYS = 224, SPOTS = 12, LIGHTS = 10;
  Object.assign(Q, { FL, MAX, LIGHTS, RS, RX0, RY0, CELLS: 128, ICE: 200, FROST: 10, BEAST: 11, FRY: 12, INK: 13, FALLS: 14, FOAM: 15, SEA: 16, JET: 17 }); // ICE — в таблице на месте куска тонкий кристалл; дальше — слои второй программы
  const f1 = v => v.toFixed(3);

  const VS = `#version 300 es
  layout(location=0) in vec2 a_pos; layout(location=1) in vec2 a_src; layout(location=2) in vec4 a_rot; layout(location=3) in vec4 a_ex;
  uniform vec4 u_view;
  out vec2 v_pos, v_src; out vec4 v_rot, v_ex;
  void main() { v_pos = a_pos; v_src = a_src; v_rot = a_rot; v_ex = a_ex; gl_Position = vec4(a_pos * u_view.xy + u_view.zw, 0.0, 1.0); }`;

  const HEAD = `#version 300 es
  precision highp float;
  uniform sampler2D u_id, u_state;
  const vec2 ORG = vec2(${f1(ART.x)}, ${f1(ART.y)}); const float SIDE = ${f1(ART.side)};
  // Кусок под точкой q и его сосед за ближайшей границей; −1 — мимо камня
  ivec2 cell(vec2 q) {
    ivec2 i = ivec2((q - ORG) / SIDE * 1024.0);
    if (i.x < 0 || i.y < 0 || i.x > 1023 || i.y > 1023) return ivec2(-1);
    return ivec2(texelFetch(u_id, i, 0).rg * 255.0 + 0.5) - 1;
  }
  // a: r — где кусок (0 — нет, 1 — на месте, дальше — номер падающей глыбы), g — корка, b — трещины, a — вспышка
  // b: r — жар трещины его доли, g — раскалён, b — слой, a — только что открылся
  vec4 stA(int i) { return i < 0 ? vec4(0.0) : texelFetch(u_state, ivec2(i, 0), 0); }
  // c: r — вырос ли тонкий кристалл, g — чёрное стекло, b — пемза, a — чернильное пятно (у кристалла — самый яркий)
  vec4 stB(int i) { return i < 0 ? vec4(0.0) : texelFetch(u_state, ivec2(i, 1), 0); }
  vec4 stC(int i) { return i < 0 ? vec4(0.0) : texelFetch(u_state, ivec2(i, 2), 0); }
  int own(vec4 a) { return int(a.r * 255.0 + 0.5); }`;

  // Размытая маска камня на месте: для тени на заднем плане и для лучей. Кристаллы свет немного пропускают
  const FS_MASK = HEAD + `
  in vec2 v_uv; out vec4 o;
  void main() {
    vec2 p = v_uv * ${f1(RS)} + vec2(${f1(RX0)}, ${f1(RY0)});
    float s = 0.0;
    for (int i = 0; i < 20; i++) {
      float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 20.0) * 9.0;
      int k = cell(p + r * vec2(cos(a), sin(a))).x;
      vec4 st = stA(k);
      if (own(st) == 1) s += stB(k).b > 0.8 ? 0.5 - 0.25 * st.b : 1.0;
    }
    o = vec4(s / 20.0);
  }`;

  // Сколько золотого света доходит от статуи до точки. Источник вытянут, как сам конёк
  const FS_RAYS = `#version 300 es
  precision highp float;
  in vec2 v_uv; out vec4 o;
  uniform sampler2D u_mask; uniform vec4 u_src; uniform vec2 u_t; // источник: x, y (0…1), полувысота, сила; время, дрожь
  float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    vec2 c = u_src.xy, d = v_uv - c;
    c.y += clamp(d.y * 0.6, -u_src.z, u_src.z);
    vec2 v = c - v_uv; float D = length(v);
    float T = 0.0, j = h21(gl_FragCoord.xy);
    for (int i = 0; i < 22; i++) T += textureLod(u_mask, v_uv + v * (float(i) + j) / 22.0, 0.0).r;
    T = exp(-T / 22.0 * D * 26.0);
    float a = atan(v.y, v.x), t = u_t.x;
    float w = 0.8 + 0.11 * sin(a * 9.0 + t * 0.5) + 0.09 * sin(a * 17.0 - t * 0.8 + 1.3) + 0.05 * sin(a * 31.0 + t * 0.37);
    float k = T * w * smoothstep(0.0, 0.14, D) * exp(-D * 3.6) * smoothstep(0.5, 0.36, length(v_uv - 0.5));
    o = vec4(vec3(1.0, 0.66, 0.26) * k * u_src.w, 0.0);
  }`;

  // Общее для обеих программ: свет поля и своих источников на рельефе
  const LIT = HEAD + `
  in vec2 v_pos, v_src; in vec4 v_rot, v_ex;
  out vec4 o;
  uniform int u_mode;
  uniform sampler2D u_a, u_b, u_ca, u_light;
  uniform vec2 u_res, u_vy; uniform vec3 u_amb, u_key; uniform float u_gi, u_lod;
  uniform int u_ns; uniform vec3 u_sp[${SPOTS}]; uniform vec4 u_sd[${SPOTS}]; uniform vec3 u_sc[${SPOTS}];
  uniform int u_nl; uniform vec4 u_lp[${LIGHTS}]; uniform vec3 u_lc[${LIGHTS}]; // свои источники: x, y, высота над камнем, дальность; цвет
  uniform vec4 u_live;                            // время, биение сердца, сколько уже освобождено, видна ли ещё статуя за кристаллами
  uniform vec4 u_touch;                           // где мяч задел статую, сила; w — пробуждение 0…1
  float lum(vec3 c) { return dot(c, vec3(0.3, 0.5, 0.2)); }
  float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  vec3 fire(float f) { f /= 1.0 + 0.12 * f; float h = sqrt(max(f, 0.0)); return vec3(1.3 * mix(h, f, 0.75), 0.36 * f * (h + f), 0.1 * f * f * f); }

  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + 1.0), f.x), f.y); }
  float fb(vec2 p) { return 0.55 * vn(p) + 0.3 * vn(p * 2.1 + 7.3) + 0.15 * vn(p * 4.3 + 1.7); }
  const vec3 GOLD = vec3(1.0, 0.66, 0.26);

  // ---------- Свет ----------
  float Gk = 0.5; // сколько брать от общего расчёта света
  float Mi = 1.0; vec4 Dm; float So; vec2 Ro, Ti; // зеркальна ли картинка (−1), снимки при четырёх светах, рассеянный, поворот куска, наклон скола (к краю, оси поля)
  // Насколько светла точка от источника в стороне d (оси поля)
  float side(vec2 d) {
    vec2 e = vec2(d.x * Ro.x + d.y * Ro.y, (d.y * Ro.x - d.x * Ro.y) * Mi), w = e * e;
    return ((e.x < 0.0 ? Dm.x : Dm.y) * w.x + (e.y < 0.0 ? Dm.z : Dm.w) * w.y) * max(0.12, 1.0 + 1.5 * dot(Ti, d));
  }
  vec3 lights(vec2 p) {
    vec3 s = u_amb * So + u_key * side(vec2(-0.447, -0.894));
    if (u_gi > 0.5) {
      vec2 fc = gl_FragCoord.xy / u_res; fc.y = fc.y * u_vy.x + u_vy.y;
      vec2 e = 3.0 / vec2(textureSize(u_light, 0));
      vec3 c = textureLod(u_light, fc, 0.0).rgb;
      vec2 g = vec2(lum(textureLod(u_light, fc + vec2(e.x, 0.0), 0.0).rgb) - lum(textureLod(u_light, fc - vec2(e.x, 0.0), 0.0).rgb),
                    lum(textureLod(u_light, fc - vec2(0.0, e.y), 0.0).rgb) - lum(textureLod(u_light, fc + vec2(0.0, e.y), 0.0).rgb));
      float m = length(g), k = clamp(m / (lum(c) + 0.03) * 4.0, 0.0, 1.0);
      c *= Gk / (1.0 + 0.9 * lum(c)); // у самого источника камень не выгорает
      s += c * mix(So, side(g / max(m, 1e-6)), k);
    }
    for (int i = 0; i < u_ns; i++) {
      vec2 d = p - u_sp[i].xy; float D = max(length(d), 1e-3);
      float k = u_sd[i].z < -1.0 ? 1.0 : smoothstep(u_sd[i].z, u_sd[i].w, dot(d / D, u_sd[i].xy));
      if (k <= 0.0) continue;
      float R = sqrt(D * D + 3600.0);
      s += u_sc[i] * (k * 0.42 * u_sp[i].z / R * (0.45 + 0.55 * smoothstep(0.0, 110.0, D)) * mix(side(-d / D), So, 3600.0 / (R * R)));
    }
    for (int i = 0; i < u_nl; i++) {
      vec2 d = u_lp[i].xy - p; float q = dot(d, d), r = u_lp[i].w * u_lp[i].w, h = u_lp[i].z * u_lp[i].z;
      if (q > r * 16.0) continue;
      float k = r / (r + 6.0 * q) * smoothstep(16.0, 6.0, q / r);
      s += u_lc[i] * k * mix(side(d / sqrt(q + 1e-3)), So, h / (h + q));
    }
    return s;
  }
  // Ярко, но не добела: у цвета сохраняется оттенок
  vec3 tame(vec3 c) { float m = max(c.r, max(c.g, c.b)); return c / (1.0 + 0.5 * m); }
  void maps(sampler2D a, sampler2D b, vec2 uv, float top, out vec3 paint) {
    vec4 x = textureLod(a, uv, u_lod), y = textureLod(b, uv, u_lod);
    paint = pow(x.rgb, vec3(2.2)); Dm = y * y * top; So = x.a * x.a * top;
  }`;

  // u_mode: 0 — тень, 1 — камень, 2 — статуя, 3 — осколок, 4 — лучи, 5 — корни, 6 — лава
  // Каждый из двух текстов ниже собирается дважды — с ROCK (SEA) и без: программа вдвое короче собирается втрое быстрее,
  // а Direct3D в Windows собирает их долго
  const part = (name, text) => text.replace('#version 300 es', '#version 300 es\n  #define ' + name);
  const FS = LIT + `
  uniform sampler2D u_field, u_glow, u_cb, u_ha, u_mask;
  #ifdef ROCK
  // ---------- Камень ----------
  float edge(vec2 q) { return textureLod(u_field, (q - ORG) / SIDE, 0.0).r * 24.0; }
  vec2 slope(vec2 q) { const float e = 1.6; return vec2(edge(q + vec2(e, 0.0)) - edge(q - vec2(e, 0.0)), edge(q + vec2(0.0, e)) - edge(q - vec2(0.0, e))) / (2.0 * e); }
  vec2 turn(vec2 v) { return vec2(v.x * v_rot.x - v.y * v_rot.y, v.x * v_rot.y + v.y * v_rot.x); } // оси картинки → оси поля

  // Стенка пролома: что видно мимо камня, если смотреть чуть вглубь
  vec4 wall(vec2 q, int me) {
    vec2 off = v_rot.zw;
    float far = 1.0, z = 0.0;
    if (me == 1 && u_live.w > 0.5) { // конёк стоит в глубине: дальше него стенок не видно
      vec2 h = (q - vec2(${f1(ART.statue[0])}, ${f1(ART.statue[1])})) / vec2(${f1(ART.horse[0])}, ${f1(ART.horse[1])}) + 0.5;
      if (all(lessThan(abs(h - 0.5), vec2(0.5))) && textureLod(u_ha, h, 0.0).a > 0.5) far = 0.3;
    }
    ivec2 k = ivec2(-1); bool hit = false;
    for (int i = 1; i <= 7; i++) { z = float(i) / 7.0 * far; k = cell(q + off * z); if (k.x >= 0 && own(stA(k.x)) == me) { hit = true; break; } }
    if (!hit) return vec4(0.0);
    float a = z - far / 7.0, b = z;
    for (int i = 0; i < 3; i++) { float m = 0.5 * (a + b); int c = cell(q + off * m).x; if (c >= 0 && own(stA(c)) == me) b = m; else a = m; }
    vec2 w = q + off * b, uv = (w - ORG) / SIDE;
    float cut = b > 0.8 * far ? smoothstep(0.0, 1.4, edge(q + off * far)) : 1.0;
    if (cut <= 0.0) return vec4(0.0);
    vec4 sb = stB(k.x);
    vec3 paint = sb.b < 0.2 ? pow(textureLod(u_a, uv, u_lod + 1.0).rgb, vec3(2.2)) * 0.5 : pow(textureLod(u_ca, uv, u_lod + 1.0).rgb, vec3(2.2)) * (sb.b > 0.8 ? 0.55 : 0.42);
    vec2 g = slope(w + off * 0.06);
    float grain = 0.75 + 0.5 * h21(floor(w * 0.45 + vec2(b * 9.0, 0.0)));
    Dm = vec4(0.5 * grain); So = 0.34 * grain; Ti = -turn(g) / max(length(g), 0.2) * 0.6;
    vec3 c = paint * lights(v_pos) * (1.0 - 0.72 * b);
    float hot = max(sb.r, sb.g) ;
    c += fire(hot * 1.5 * (1.0 - 0.5 * b)) * 0.55;
    if (stC(k.x).g > 0.0) c *= 0.3; // у стекла и бок чёрный
    if (sb.b > 0.8) c += paint * GOLD * (0.5 + 0.5 * u_live.y) * 0.8 * b; // кристаллы светятся из глубины
    return vec4(tame(c), 1.0) * cut;
  }

  vec4 rock() {
    int me = int(v_ex.x + 0.5);
    vec2 q = v_src, uv = (q - ORG) / SIDE;
    ivec2 k = cell(q);
    vec4 a = stA(k.x);
    Ro = v_rot.xy; Ti = vec2(0.0);
    vec4 cc = stC(k.x);
    vec3 f = textureLod(u_field, uv, 0.0).rgb * vec3(24.0, 48.0, 48.0) - vec3(0.0, 0.0, 8.0);
    float set = 0.0; bool air = k.x < 0 || own(a) != me; // здесь пролом
    if (!air && cc.g > 0.0) { // стекло затягивает пролом от краёв к середине
      set = smoothstep(0.0, 0.1, cc.g * 1.5 - 0.95 * clamp(f.x / 24.0, 0.0, 1.0) - 0.4 * vn(q * 0.12));
      air = set <= 0.0;
    }
    if (air) return wall(q, me); // стенка зовётся в одном месте: каждый вызов Direct3D собирает заново, и долго
    vec4 b = stB(k.x), na = stA(k.y), nb = stB(k.y);
    bool open = k.y < 0 || own(na) != me;
    float d = k.y < 0 ? min(f.x, f.z) : f.x, cut = open ? smoothstep(0.1, 1.3, d) : 1.0;
    // корка осыпается от краёв пятнами
    float bare = 0.0;
    vec3 paint, p2; vec4 D2; float S2;
    if (a.g < 0.999) {
      float n = 0.5 * textureLod(u_a, uv, 2.0).a + 0.35 * h21(floor(q * 0.4)) + 0.25 * clamp(f.x / 14.0, 0.0, 1.0);
      bare = a.g <= 0.001 ? 1.0 : smoothstep(-0.05, 0.05, n - a.g * 1.1);
    }
    if (bare < 1.0) { maps(u_a, u_b, uv, ${f1(ART.max.skin)}, paint); }
    if (bare > 0.0) {
      vec4 D1 = Dm; float S1 = So; vec3 p1 = paint;
      maps(u_ca, u_cb, uv, ${f1(ART.max.core)}, paint);
      if (bare < 1.0) { paint = mix(p1, paint, bare); Dm = mix(D1, Dm, bare); So = mix(S1, So, bare); }
    }
    if (cc.b > 0.0) { // пемза: светлая, вся в порах
      vec2 g = q * 0.19, id = floor(g); float hole = 0.0;
      for (int i = 0; i < 9; i++) { vec2 n = id + vec2(i % 3 - 1, i / 3 - 1), h = vec2(h21(n), h21(n + 17.3)); hole = max(hole, smoothstep(0.1, -0.06, length(g - n - h) - 0.13 - 0.26 * h21(n + 5.1))); }
      float lift = smoothstep(0.0, 0.25, cc.b * 1.25 - vn(q * 0.07));
      paint = mix(paint, vec3(0.62, 0.55, 0.46) * (0.62 + 0.6 * lum(paint)) * (1.0 - 0.86 * hole), lift);
      So = mix(So, So * 0.7 + 0.1, lift); Dm = mix(Dm, Dm * 0.8 + 0.06, lift);
    }
    if (cc.g > 0.0) { // чёрное стекло: гладкое, в раковистых изломах, как у колотой бутылки
      vec2 g = slope(q); float n = 6.0 * vn(q * 0.05) + 2.0 * vn(q * 0.13);
      vec2 w = g * cos(f.x * 0.5 + n) + vec2(sin(n * 1.7), cos(n * 1.3)) * 0.55;
      Dm = pow(clamp(vec4(-w.x, w.x, -w.y, w.y), 0.0, 1.0), vec4(3.0)) * 2.6 + 0.03; So = 0.2 + 0.3 * exp(-f.x * 0.35);
      paint = mix(vec3(0.06, 0.07, 0.095), vec3(0.3, 0.44, 0.46), exp(-f.x * 0.24));
    }
    bool gem = b.b > 0.8 && cc.g <= 0.0;
    float jewel = gem ? bare : 0.0;
    // скол по открытому краю
    float side0 = 0.0;
    if (open) {
      float w = 1.0 - clamp(d / 7.0, 0.0, 1.0);
      if (w > 0.0) {
        vec2 g = slope(q);
        g /= max(length(g), 0.2);
        side0 = step(0.0, dot(g, v_rot.zw)); // за этим краем видна стенка: он переходит в неё, а не в пустоту
        Ti = -turn(g) * w * 0.85;
        float chip = smoothstep(0.35, 1.0, w);
        So = mix(So, 0.42, chip * 0.6); Dm = mix(Dm, vec4(0.62), chip * 0.6);
        paint = mix(paint, paint * 0.8 + 0.16, chip * 0.7);
      }
    }
    float t = u_live.x, beat = u_live.y;
    // снизу по камню ходят блики от воды
    vec2 w1 = v_pos * 0.021 + vec2(0.0, t * 0.16); w1 += 0.9 * sin(w1.yx * 1.7 + vec2(t * 0.5, -t * 0.4)); w1 += 0.5 * sin(w1.yx * 2.9 + vec2(-t * 0.3, t * 0.45));
    float net = pow(1.0 - abs(sin(w1.x) * cos(w1.y)), 7.0) * smoothstep(180.0, 640.0, v_pos.y);
    vec3 L = lights(v_pos) + vec3(0.35, 0.95, 1.15) * net * side(vec2(0.0, 1.0)) * 1.1;
    if (gem) L *= 1.0 - 0.45 * bare * smoothstep(0.6, 2.4, lum(L));              // кристалл рядом с мячом не выгорает
    vec3 c = paint * L;
    if (cc.g > 0.0) { c += vec3(0.75, 0.85, 1.0) * dot(Dm, vec4(0.25)) * (0.1 + 0.16 * min(lum(L), 3.0)); cut *= set; }
    if (!open && na.g > 0.5) c *= 1.0 - 0.62 * bare * exp(-f.x * 0.2);              // с этого куска верх сбит, а сосед ещё под коркой: он выше и бросает тень
    if (cc.a > 0.0) c *= 1.0 - 0.94 * smoothstep(0.0, 0.22, cc.a * 1.35 - 0.7 * fb(q * 0.09) - 0.3 * clamp(f.x / 20.0, 0.0, 1.0)); // проступают чернила
    float ore = smoothstep(0.12, 0.4, paint.r - 1.7 * paint.b) * (1.0 - bare);     // золотая жилка поблёскивает
    c += GOLD * ore * (0.16 + 0.12 * beat + 0.9 * pow(max(0.0, sin(q.x * 0.045 + q.y * 0.03 - t * 0.9)), 14.0)) * (0.4 + So);
    vec2 cen = q - vec2(${f1(ART.statue[0])}, ${f1(ART.statue[1])});
    float near = exp(-dot(cen, cen) / 36000.0);
    // свет из глубины: сквозь кристаллы и прожилки агата
    vec3 inner = pow(textureLod(u_glow, uv, 0.0).rgb, vec3(2.2)) * ${f1(ART.max.glow)};
    if (cc.g <= 0.0) c += inner * bare * (0.13 + 0.2 * beat + 0.22 * a.b) * (gem ? 1.0 : 0.6);
    // за матовым кристаллом угадывается статуя, за треснувшим — видна
    if (jewel > 0.0 && u_live.w > 0.0) {
      vec2 h = cen / vec2(${f1(ART.horse[0])}, ${f1(ART.horse[1])}) + 0.5 + (Dm.xz - Dm.yw) * vec2(0.05, 0.03) / (0.15 + So);
      if (all(lessThan(abs(h - 0.5), vec2(0.5)))) {
        vec4 s = textureLod(u_ha, h, mix(4.2, 2.2, a.b));
        vec3 gold = pow(s.rgb / max(s.a, 0.02), vec3(2.2)) * (0.14 + 0.3 * lum(L) + 0.22 * beat);
        c = mix(c, c * 0.7 + gold * (0.45 + min(2.2 * (Dm.x + Dm.z), 1.1)), jewel * s.a * mix(0.62, 0.85, a.b));
      }
    }
    // швы между кусками: чем ближе к свободе и чем сильнее треснул кусок, тем больше света оттуда
    if (!open) {
      float seam = 0.75 * exp(-f.x * f.x * 0.3) + 0.2 * exp(-f.x * 0.4);
      float s = near * (0.1 + 0.55 * u_live.z) * (0.35 + 0.65 * beat) + 0.9 * max(a.b * 0.8, na.b * 0.4) * (0.6 + 0.4 * beat);
      c += GOLD * seam * s * (1.0 - 0.5 * float(b.b < 0.2));
      // разлом между долями: внутри лава
      float heat = max(b.r, nb.r);
      if (heat > 0.01) {
        float w = 0.8 + 0.2 * sin(t * 3.1 + q.x * 0.05 - q.y * 0.07), y = max(f.y, 0.0);
        c += fire(heat * w * (2.6 * exp(-y * y * 0.35) + 0.9 * exp(-y * 0.32)));
      }
    } else if (max(b.r, a.a) > 0.01) c += fire(b.r * 1.4 * exp(-d * 0.35)); // край, по которому только что оторвалось
    // карман с лавой: просвечивает по полосам, перед взрывом раскаляется весь
    if (b.g > 0.0) {
      float flow = 0.5 + 0.5 * sin(q.x * 0.09 + q.y * 0.06 + t * 1.7) * sin(q.y * 0.11 - t * 1.1);
      float mean = textureLod(u_a, uv, 5.0).a;
      float pit = mix(smoothstep(0.95, 0.35, So / (mean * mean * ${f1(ART.max.skin)})), smoothstep(0.55, 0.95, lum(paint) + 0.2), bare); // по ямкам корки, по полосам агата
      c = c * (1.0 - 0.5 * b.g * pit) + fire(b.g * (0.03 + mix(2.8, 0.9, bare) * pit * (0.35 + 0.9 * flow) + 1.2 * exp(-f.x * 0.45) + 0.9 * max(b.g - 0.4, 0.0) * (0.5 + flow)));
    }
    c += (paint * 0.8 + 0.12) * a.a * 0.36;                                       // вспышка удара
    c += GOLD * b.a * exp(-f.x * 0.25) * 0.7;                                      // только что открылся
    if (me > 1) c *= v_ex.z;                                                       // под водой темнее
    c = mix(c, c * mix(1.0, 0.55, side0), 1.0 - cut); cut = max(cut, side0);
    return vec4(tame(c), 1.0) * cut;
  }

  void main() { o = rock(); }
  #else
  // ---------- Статуя ----------
  vec4 horse() {
    vec4 x = textureLod(u_a, v_src, u_lod), y = textureLod(u_b, v_src, u_lod);
    if (x.a < 0.004) return vec4(0.0);
    vec3 paint = pow(x.rgb / x.a, vec3(2.2));
    Dm = y * y * ${f1(ART.max.horse)}; So = dot(Dm, vec4(0.25)); Ro = v_rot.xy; Ti = vec2(0.0);
    Gk = 0.14;
    vec3 L = lights(v_pos) * 0.62;
    float beat = u_live.y, up = u_touch.w, t = u_live.x;
    L += GOLD * (So * (0.12 + 0.16 * beat + 0.3 * up) + 0.05);
    if (u_touch.z > 0.0) { // от удара мяча по золоту бежит волна блеска
      float r = length(v_pos - u_touch.xy) - (1.0 - u_touch.z) * 330.0;
      L += vec3(1.5, 1.2, 0.75) * So * exp(-r * r / 900.0) * u_touch.z * 2.4;
    }
    float run = v_src.y * 1.25 - 0.15 + 0.12 * v_src.x - fract(t * 0.11 + 0.35) * 2.6; // блик, что изредка проходит по статуе
    L += vec3(1.3, 1.15, 0.85) * So * exp(-run * run * 260.0) * 0.9 * (1.0 - up);
    vec3 c = paint * L;
    float rim = clamp(1.25 - 1.5 * textureLod(u_a, v_src, 2.6).a, 0.0, 1.0);                                // кромка светится: сзади тоже золотой свет
    c += vec3(1.0, 0.6, 0.2) * rim * (0.35 + 0.3 * beat);
    if (up > 0.0) { // ожил: по золоту бегут краски морской воды
      vec3 rain = 0.5 + 0.5 * cos(6.2832 * (vec3(0.02, 0.36, 0.6) + v_src.y * 1.3 - t * 0.28 + So * 0.35));
      c += (paint * 0.45 + 0.55) * rain * So * 0.5 * up;
      c += paint * 0.1 * up;
    }
    c = mix(c, c * vec3(0.48, 0.78, 0.86) + vec3(0.0, 0.025, 0.05), v_ex.y);                                    // под водой
    return vec4(tame(c) * x.a, x.a) * v_ex.w;
  }

  // ---------- Осколок ----------
  vec4 shard() {
    vec2 uv = (v_src - ORG) / SIDE;
    Ro = v_rot.xy; Ti = v_rot.zw * (1.0 - v_ex.y); // к краю — скол
    vec3 paint; float chip = smoothstep(0.4, 0.0, v_ex.y);
    if (v_ex.x > 2.5) { Dm = vec4(0.5, 0.2, 0.7, 0.1); So = 0.25; paint = vec3(0.07, 0.085, 0.11); } // стекло
    else if (v_ex.x > 0.5) maps(u_ca, u_cb, uv, ${f1(ART.max.core)}, paint); else maps(u_a, u_b, uv, ${f1(ART.max.skin)}, paint);
    Dm = mix(Dm, vec4(0.6), chip * 0.6); So = mix(max(So, 0.12), 0.4, chip * 0.6); paint = mix(paint, paint * 0.8 + 0.15, chip * 0.7);
    vec3 c = paint * lights(v_pos);
    if (v_ex.x > 1.5 && v_ex.x < 2.5) c += paint * vec3(1.0, 0.8, 0.95) * 0.55; // кристалл несёт свет с собой
    c += fire(v_ex.z * 1.6);
    float aa = smoothstep(0.0, max(fwidth(v_ex.y), 1e-4) * 1.2, v_ex.y);
    return vec4(tame(c), 1.0) * aa * v_ex.w;
  }

  // ---------- Корни ----------
  // v_ex.xy — сколько корней обеих долей ещё цело (1 — все; доля упала — остаются обрубки у потолка), z — качаются
  vec4 root() {
    vec2 uv = v_src; uv.x += sin(u_live.x * 1.1 + v_src.x * 9.0) * v_src.y * v_src.y * v_ex.z * 0.02;
    vec4 x = textureLod(u_a, uv, u_lod), y = textureLod(u_b, uv, u_lod); vec2 s = textureLod(u_ca, uv, 0.0).rg;
    vec4 sh = textureLod(u_a, uv - vec2(0.012, 0.045), u_lod + 2.2); vec2 ss = textureLod(u_ca, uv - vec2(0.012, 0.045), 0.0).rg;
    float jag = 0.05 * sin(v_src.x * 170.0) + 0.04 * sin(v_src.x * 410.0 + 1.0);
    float a = x.a * step(1.0 - (s.r > s.g ? v_ex.x : v_ex.y), max(s.r, s.g) + jag);
    float dark = sh.a * 0.6 * step(1.0 - (ss.r > ss.g ? v_ex.x : v_ex.y), max(ss.r, ss.g) + jag) * step(0.05, max(ss.r, ss.g)) * v_ex.w; // v_ex.w = 0 — корень натянут сам по себе (geode-draw.js cords)
    vec3 paint = pow(x.rgb / max(x.a, 0.02), vec3(2.2));
    Dm = y * y * ${f1(ART.max.roots)}; So = dot(Dm, vec4(0.25)) * 0.9; Ro = vec2(1.0, 0.0); Ti = vec2(0.0);
    return vec4(tame(paint * lights(v_pos) * 1.25) * a, a + (1.0 - a) * dark);
  }

  // ---------- Лава ----------
  // v_src: поперёк струи −1…1 и вдоль, px, вместе с самой лавой; v_ex: полутолщина, возраст 0…1, 1 — капля (v_rot.zw — точка в круге), видимость
  vec4 lava() {
    float w = v_ex.x, age = v_ex.y, r = v_ex.z > 0.5 ? length(v_rot.zw) : abs(v_src.x);
    vec2 p = vec2(v_src.x * w, v_src.y);
    float n = fb(p * vec2(0.13, 0.045)), d = 1.0 - r + (n - 0.5) * 0.55;            // край живой, не по линейке
    float aa = max(fwidth(v_src.x), 0.02), a = smoothstep(0.1, 0.1 + 1.6 * aa, d) * v_ex.w;
    if (a <= 0.0) return vec4(0.0);
    float h = sqrt(clamp(1.0 - (1.0 - min(d, 1.0)) * (1.0 - min(d, 1.0)), 0.0, 1.0));  // струя круглая
    float m = fb(p * vec2(0.21, 0.07) + vec2(3.0, u_live.x * 0.35)), vein = 1.0 - abs(2.0 * m - 1.0);
    float crust = smoothstep(0.54, 0.68, fb(p * vec2(0.17, 0.085) + 11.0) + 0.24 * age + 0.16 * (1.0 - h) - 0.03);
    vec3 c = fire((0.42 + 1.15 * h * h) * (0.6 + 1.0 * vein * vein) * (1.0 - 0.3 * age));
    Ro = v_rot.xy; Ti = vec2(0.0); Dm = vec4(max(0.0, -v_src.x), max(0.0, v_src.x), 0.35, 0.2) * h + 0.12; So = 0.35 * h;
    c = mix(c, vec3(0.10, 0.075, 0.08) * lights(v_pos) + fire(0.16 + 0.25 * vein), crust * 0.94);
    return vec4(tame(c) * a, a);
  }

  void main() {
    if (u_mode == 2) o = horse();
    else if (u_mode == 3) o = shard();
    else if (u_mode == 5) o = root();
    else if (u_mode == 6) o = lava();
    else {
      vec2 uv = (v_src - vec2(${f1(RX0)}, ${f1(RY0)})) / ${f1(RS)};
      if (u_mode == 0) o = vec4(0.0, 0.004, 0.012, 1.0) * min(1.0, textureLod(u_mask, uv, 0.0).r * 1.5) * v_ex.w;
      else { vec3 c = textureLod(u_mask, uv, 0.0).rgb; o = vec4(max(c + (h21(gl_FragCoord.xy) - 0.5) / 160.0 * step(0.002, c.r), 0.0) * v_ex.w, 0.0); }
    }
  }
  #endif`;

  const [FX0, FX1, FY0, FY1] = ART.frost;
  // u_mode: FROST — тонкие кристаллы, BEAST — мурена и руда, FRY — малёк, INK — чернила, FALLS — водопад, FOAM — где вода падает в море, SEA — живой свет под
  // водой, JET — гейзер
  const FS_LIFE = LIT + `
  // u_a, u_b — краска и свет, u_ca — порядок роста игл
  // v_src — точка чертежа
  #ifndef SEA
  vec4 frost() {
    ivec2 k = cell(v_src);
    vec4 a = stA(k.x), c = stC(k.x);
    if (k.x < 0 || own(a) != ${Q.ICE}) return vec4(0.0);
    vec2 uv = (v_src - vec2(${f1(FX0)}, ${f1(FY0)})) / vec2(${f1(FX1 - FX0)}, ${f1(FY1 - FY0)});
    vec4 x = textureLod(u_a, uv, u_lod), y = textureLod(u_b, uv, u_lod);
    float born = textureLod(u_ca, uv, 0.0).r, al = x.a * smoothstep(0.0, 0.07, c.r * 1.1 - born), t = u_live.x;
    vec3 paint = pow(x.rgb / max(x.a, 0.02), vec3(2.2));
    Dm = y * y * ${f1(ART.max.frost)}; So = dot(Dm, vec4(0.25)); Ro = v_rot.xy; Ti = vec2(0.0); Gk = 0.35;
    vec3 L = lights(v_pos);
    float tip = exp(-abs(c.r * 1.1 - born) * 16.0) * (1.0 - smoothstep(0.92, 1.0, c.r));   // растущие концы светятся
    float lit = lum(L), beat = 0.7 + 0.3 * sin(t * 4.2); lit /= 1.0 + 1.2 * lit;   // вплотную к свету — не в белое пятно
    vec3 q = paint * (0.5 + 0.9 * lit + 1.4 * So) * vec3(0.8, 0.95, 1.12) + vec3(0.75, 0.85, 1.0) * (tip * 0.8 + 0.35 * a.a);
    // между иглами — прозрачный лёд в гранях: кусок цельный, и сквозь него видно конька
    vec2 g = v_src * 0.082, id = floor(g); float d1 = 9.0, d2 = 9.0, h = 0.0;
    for (int i = 0; i < 9; i++) { vec2 n = id + vec2(i % 3 - 1, i / 3 - 1); float d = length(g - n - vec2(h21(n), h21(n + 31.7))); if (d < d1) { d2 = d1; d1 = d; h = h21(n + 9.4); } else d2 = min(d2, d); }
    float set = smoothstep(0.0, 0.25, c.r * 1.3 - 0.75 * born - 0.25 * h), rib = 1.0 - smoothstep(0.02, 0.12, d2 - d1), shine = pow(max(0.0, sin(h * 40.0 + t * 0.9 + v_src.x * 0.03)), 12.0);
    vec3 f = mix(vec3(0.16, 0.5, 1.0), vec3(0.74, 0.36, 1.0), smoothstep(0.3, 0.7, vn(v_src * 0.035))) * (0.3 + 0.85 * h) * (0.75 + 0.6 * lit) + vec3(0.8, 0.9, 1.0) * (0.28 * rib + 1.3 * shine * h);
    float film = set * (0.4 + 0.22 * h + 0.25 * rib);
    q = mix(q, q * vec3(1.0, 0.72, 1.05) + vec3(0.06, 0.02, 0.1), c.a * beat); f += c.a * beat * vec3(0.34, 0.12, 0.5) * (0.25 + 0.8 * h);   // самый яркий: от него всё и растёт
    al *= 0.7;
    return vec4(tame(q) * al, al) + vec4(tame(f) * film, film) * (1.0 - al);
  }
  // v_src — точка листа, px картинки; v_ex: зеркально ли, насколько ушло в тень норы, вспышка, видимость
  vec4 beast() {
    vec2 uv = v_src / vec2(${f1(ART.beast.w)}, ${f1(ART.beast.h)});
    vec4 x = textureLod(u_a, uv, u_lod), y = textureLod(u_b, uv, u_lod);
    if (x.a < 0.004) return vec4(0.0);
    vec3 paint = pow(x.rgb / x.a, vec3(2.2));
    Dm = y * y * ${f1(ART.max.beast)}; So = dot(Dm, vec4(0.25)) * 1.1; Ro = v_rot.xy; Ti = vec2(0.0); Mi = v_ex.x; Gk = 0.4;
    vec3 l = lights(v_pos), c = paint * (l * 0.62 + 0.1) * (1.0 - v_ex.y);
    if (v_src.x > ${f1(ART.beast.at.ore[0])}) c = c * 1.5 + vec3(0.4, 0.55, 0.95) * (0.16 + 0.55 * So) * (0.75 + 0.35 * sin(u_live.x * 3.0)); // руда — сизый металл, отсвечивает сама
    c += (paint * 0.7 + 0.12) * v_ex.z;
    return vec4(tame(c) * x.a, x.a) * v_ex.w;
  }
  // v_ex: z — яркость, w — видимость
  vec4 fry() {
    vec4 x = textureLod(u_a, v_src, u_lod);
    if (x.a < 0.004) return vec4(0.0);
    return vec4(tame(pow(x.rgb / x.a, vec3(2.2)) * v_ex.z) * x.a, x.a) * v_ex.w;
  }
  // v_ex: x, y — откуда вырвались, z — докуда дошли, w — густота
  vec4 ink() {
    float t = u_live.x; vec2 p = v_pos * 0.0062;
    vec2 w = vec2(fb(p + vec2(0.0, t * 0.05)), fb(p + vec2(5.2, -t * 0.04)));
    float n = fb(p * 1.6 + 2.4 * w + vec2(t * 0.03, 0.0)), d = length(v_pos - v_ex.xy) + 170.0 * (n - 0.5);
    float k = smoothstep(v_ex.z, v_ex.z - 150.0, d) * (0.8 + 0.2 * smoothstep(0.35, 0.7, n)) * v_ex.w;
    k *= smoothstep(905.0, 760.0, v_pos.y + 60.0 * (w.x - 0.5));                          // к воде редеет: ракетку видно
    float hole = 0.0;
    for (int i = 0; i < u_nl; i++) { vec2 e = v_pos - u_lp[i].xy; float r = u_lp[i].w * 1.25; hole = max(hole, exp(-dot(e, e) / (r * r)) * min(1.0, lum(u_lc[i]) * 1.3)); }
    k *= 1.0 - 0.9 * hole * (0.8 + 0.4 * n);
    vec3 c = vec3(0.006, 0.007, 0.018) + vec3(0.03, 0.035, 0.07) * pow(smoothstep(0.42, 0.8, n), 2.0) + vec3(0.08, 0.1, 0.13) * hole * k * w.y;
    return vec4(c * k, k);
  }
  void main() {
    if (u_mode == ${Q.FROST}) o = frost();
    else if (u_mode == ${Q.BEAST}) o = beast();
    else if (u_mode == ${Q.FRY}) o = fry();
    else o = ink();
  }
  #else
  // v_src: поперёк −1…1 и вдоль, px; v_ex: полуширина, сила, длина
  vec4 falls() {
    float t = u_live.x, x = v_src.x, y = v_src.y, fall = y * 0.0125 - t * 6.5;
    float wob = 0.16 * (vn(vec2(y * 0.02 - t * 7.0, 3.0)) - 0.5) + 0.1 * (vn(vec2(y * 0.05 - t * 11.0, 9.0)) - 0.5);
    float r = abs(x + wob), body = 1.0 - smoothstep(0.62, 0.98, r + 0.3 * (fb(vec2(x * 3.0, fall * 1.7)) - 0.4));
    float s = fb(vec2(x * 4.5 + 3.0, fall)), foam = smoothstep(0.5, 0.78, s + 0.25 * r + 0.25 * smoothstep(v_ex.z - 90.0, v_ex.z, y));
    float al = body * (0.42 + 0.5 * foam) * v_ex.y * smoothstep(0.0, 14.0, y) * smoothstep(v_ex.z, v_ex.z - 24.0, y);
    Dm = vec4(max(0.0, -x), max(0.0, x), 0.5, 0.15) * 0.9 + 0.15; So = 0.5; Ro = vec2(1.0, 0.0); Ti = vec2(0.0); Gk = 0.35;
    vec3 L = lights(v_pos), c = mix(vec3(0.07, 0.3, 0.38), vec3(0.7, 0.88, 0.95), foam) * (0.45 + 0.5 * L) + vec3(0.03, 0.14, 0.17) * (1.0 - r);
    return vec4(tame(c) * al, al);
  }
  // Там, где вода бьёт о воду. v_src — от точки удара, px (y вниз, 0 — поверхность); v_ex: сила, полуширина струи, сколько воды внизу
  vec4 plunge() {
    float t = u_live.x, x = v_src.x, y = v_src.y, W = v_ex.y, ax = abs(x);
    vec3 L = vec3(0.0); Dm = vec4(max(0.0, -x), max(0.0, x), 60.0, 10.0) / 60.0 * 0.6 + 0.2; So = 0.5; Ro = vec2(1.0, 0.0); Ti = vec2(0.0); Gk = 0.35;
    L = lights(v_pos);
    // буруны: рваная шапка пены, всё время взлетает и опадает
    float n = fb(vec2(x * 0.05 + 2.0, y * 0.045 + t * 2.7)), m = fb(vec2(x * 0.11 - t * 0.7, y * 0.12 + t * 4.6));
    float cap = (12.0 + 46.0 * vn(vec2(x * 0.075, t * 3.4)) * vn(vec2(x * 0.03 + 7.0, t * 2.1 + 4.0)) + 12.0 * m) * exp(-x * x / (2.6 * W * W)) + 8.0 * vn(vec2(x * 0.09, t * 2.3)) * exp(-x * x / (9.0 * W * W));
    float edge = 11.0 * fb(vec2(x * 0.07 + 5.0, t * 1.5)), up = smoothstep(-cap - 2.0, -cap + 12.0, y) * smoothstep(5.0 + edge, -3.0 + edge, y) * smoothstep(4.0, 13.0, cap);
    float froth = up * (0.35 + 0.65 * smoothstep(0.3, 0.62, 0.55 * n + 0.45 * m));
    // хлопья на поверхности: их разносит от места удара, на ходу они рвутся и тают
    vec2 q = vec2(x, (y - 5.0) * 3.3); float e = length(q); vec2 d = q / max(e, 1.0);
    float f0 = fract(t * 0.55), f1 = fract(t * 0.55 + 0.5);
    float a = mix(fb((q - d * f0 * 64.0) * 0.048 + 3.0), fb((q - d * f1 * 64.0) * 0.048 + 17.0), abs(2.0 * f0 - 1.0));
    float flake = smoothstep(0.45, 0.57, a + 0.12 * exp(-e / 40.0) - 0.0006 * e) * exp(-e * e / 15000.0) * smoothstep(-1.0, 5.0, y) * smoothstep(34.0, 12.0, y);
    // вглубь: клубы пузырей, которые струя утащила за собой
    float w = W * 1.05 + y * 0.42, h = min(v_ex.z, 118.0), core = exp(-x * x / (w * w)) * smoothstep(0.0, 12.0, y) * smoothstep(h, h * 0.15, y);
    float b = fb(vec2(x * 0.055 + 0.5 * sin(y * 0.05 - t * 1.3), y * 0.045 - t * 1.9)), c = fb(vec2(x * 0.13, y * 0.11 - t * 1.2 + 6.0));
    float cloud = core * smoothstep(0.36, 0.74, 0.65 * b + 0.45 * c + 0.12 * (1.0 - y / h));
    float white = clamp(froth + 0.75 * flake, 0.0, 1.0), al = clamp(white * 0.86 + cloud * 0.5 * (1.0 - white), 0.0, 1.0) * v_ex.x;
    vec3 col = mix(vec3(0.1, 0.42, 0.5) * (0.35 + 0.45 * L) + vec3(0.03, 0.2, 0.24) * b, vec3(0.72, 0.9, 0.96) * (0.34 + 0.42 * L) * (0.72 + 0.5 * m), white / max(white + cloud * 0.5, 0.01));
    return vec4(tame(col) * al, al);
  }
  // Живой свет: крошечные огни и светящиеся нити, что завиваются вокруг середины облака. v_src: от середины и вглубь, px; v_ex: ширина, яркость, сколько воды внизу
  vec4 sea() {
    float t = u_live.x, x = v_src.x, y = v_src.y, R = v_ex.x, h = min(v_ex.z, 150.0);
    vec2 p = vec2(x, (y - 32.0) * (y < 32.0 ? 2.4 : 1.5)) / R;
    float body = exp(-dot(p, p) * 1.9) * smoothstep(-1.0, 7.0, y) * smoothstep(h, h * 0.45, y);
    if (body < 0.004) return vec4(0.0);
    vec2 w = vec2(fb(p * 1.9 + vec2(t * 0.22, 1.0)), fb(p * 1.9 + vec2(4.1, -t * 0.19)));
    float f = fb(p * 2.6 + 2.6 * w + vec2(-t * 0.16, t * 0.1)), g = fb(p * 4.4 - 2.2 * w + vec2(t * 0.2, 8.0));
    float thread = pow(max(0.0, 1.0 - abs(2.0 * f - 0.98) * 1.5), 7.0) + 0.6 * pow(max(0.0, 1.0 - abs(2.0 * g - 0.96) * 1.6), 9.0);
    float s = 0.0;
    for (int k = 0; k < 2; k++) {
      float z = k == 0 ? 0.075 : 0.13; vec2 u = (vec2(x, y) + 26.0 * w + vec2(0.0, t * (k == 0 ? 5.0 : -3.0))) * z, id = floor(u), o = vec2(h21(id + float(k) * 7.0), h21(id + 41.0));
      float r = length(u - id - 0.2 - 0.6 * o) / z;
      s += exp(-r * r * 0.32) * smoothstep(0.35, 1.0, sin(t * (1.2 + 2.4 * o.x) + 6.28 * o.y)) * (k == 0 ? 1.0 : 0.6);
    }
    vec3 c = vec3(0.004, 0.13, 0.19) * (0.3 + 1.3 * f) + mix(vec3(0.0, 0.42, 0.56), vec3(0.1, 0.66, 0.44), smoothstep(0.35, 0.65, g)) * thread * 1.05 + vec3(0.35, 0.8, 0.72) * s * 0.75;
    float e = body * v_ex.y;
    return vec4(tame(c) * e, 0.0);
  }
  // Гейзер. v_src: поперёк и вверх от поверхности, px; v_ex: высота, как далеко зашёл распад, бьёт ли уже в камень
  vec4 jet() {
    float t = u_live.x, x = v_src.x, y = v_src.y, H = max(v_ex.x, 1.0), off = v_ex.y, top = H - y;
    float sway = 7.0 * (vn(vec2(y * 0.012 - t * 2.6, 2.0)) - 0.5) * smoothstep(0.0, 90.0, y);
    float w = 26.0 + 26.0 * exp(-y / 22.0) + 0.02 * y + v_ex.z * 46.0 * exp(-max(top, 0.0) / 20.0), r = abs(x + sway) / w, run = y * 0.0125 - t * 7.5;
    float n = fb(vec2(x * 0.075 + 3.0, run)), m = fb(vec2(x * 0.16 - 2.0, run * 2.1 + 5.0)), body = 1.0 - smoothstep(0.5, 1.0, r + 0.95 * (n - 0.4) * (0.5 + r));
    float cut = smoothstep(-3.0, 13.0, top + 26.0 * (vn(vec2(x * 0.11, t * 9.0)) - 0.62));   // рваный верх
    float tear = smoothstep(off * 1.25 - 0.3, off * 1.25, 0.6 * fb(vec2(x * 0.06, y * 0.022 - t * 1.4)) + 0.4 * m + 0.25 * (1.0 - y / H));   // опадает клочьями, сперва сверху
    float foam = smoothstep(0.36, 0.66, 0.55 * n + 0.5 * m + 0.16 * r + 0.26 * exp(-max(top, 0.0) / 26.0) + 0.16 * exp(-y / 24.0));
    float al = clamp(body * (0.62 + 0.38 * foam), 0.0, 1.0) * cut * tear * smoothstep(-6.0, 6.0, y);
    Dm = vec4(max(0.0, -x), max(0.0, x), 9.0, 3.0) / 18.0 + 0.15; So = 0.5; Ro = vec2(1.0, 0.0); Ti = vec2(0.0); Gk = 0.35;
    vec3 L = lights(v_pos), c = mix(vec3(0.03, 0.2, 0.28), vec3(0.66, 0.84, 0.9), foam) * (0.46 + 0.34 * L);
    c += vec3(0.0, 0.34, 0.36) * exp(-r * r * 3.0) * smoothstep(0.38, 0.62, m) * (1.0 - off);   // живой свет в середине столба
    return vec4(tame(c) * al, al);
  }
  void main() {
    if (u_mode == ${Q.FALLS}) o = falls();
    else if (u_mode == ${Q.FOAM}) o = plunge();
    else if (u_mode == ${Q.SEA}) o = sea();
    else o = jet();
  }
  #endif`;

  // Краску со рассеянным светом — в одну картинку, четыре света — в другую
  const FS_PACK = `#version 300 es
  precision highp float;
  uniform sampler2D u_p, u_l; uniform ivec2 u_n; uniform int u_k; out vec4 o;
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    if (u_k == 0) o = vec4(texelFetch(u_l, p, 0).r, texelFetch(u_l, p + ivec2(u_n.x, 0), 0).r, texelFetch(u_l, p + ivec2(0, u_n.y), 0).r, texelFetch(u_l, p + u_n, 0).r);
    else {
      vec4 c = texelFetch(u_p, p, 0);
      o = u_k == 1 ? vec4(c.rgb, textureLod(u_l, (vec2(0.0, 2.0) * vec2(u_n) + clamp(gl_FragCoord.xy * 0.5, vec2(0.5), vec2(u_n) * 0.5 - 0.5)) / (vec2(2.0, 2.5) * vec2(u_n)), 0.0).r) : vec4(c.rgb * c.a, c.a);
    }
  }`;

  // Файлы держим в памяти сжатыми: после потери контекста они понадобятся снова
  let files = null;
  Q.fetch = () => files || (files = Promise.all(FILES.map(f => fetch(DIR + f).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.blob(); }))).catch(e => { files = null; throw e; }));
  const pause = () => new Promise(r => { setTimeout(r, 20); });

  Q.painter = function (gl, program, make, full, VS_FULL, hdr) {
    const pRock = program(VS, part('ROCK', FS), true), pr = program(VS, FS, true), pLife = program(VS, FS_LIFE, true), pSea = program(VS, part('SEA', FS_LIFE), true), pMask = program(VS_FULL, FS_MASK, true), pRays = program(VS_FULL, FS_RAYS, true), pPack = program(VS_FULL, FS_PACK, true);
    const P = { ready: false }, tex = {}, state = new Uint8Array(Q.CELLS * 3 * 4);
    const data = P.data = new Float32Array(MAX * FL);
    const vao = gl.createVertexArray(), vbo = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    [2, 2, 4, 4].reduce((off, size, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, FL * 4, off * 4); return off + size; }, 0);
    gl.bindVertexArray(null);
    const fb = gl.createFramebuffer();
    const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
    function texture(min, mag = min) {
      const t = gl.createTexture();
      bind(0, t);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, min], [gl.TEXTURE_MAG_FILTER, mag], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    }
    const blank = (w, h, inner, format, type, min, mag) => { const t = texture(min, mag); gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, null); return t; };
    const onto = (t, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); };
    async function picture(blob, inner, format, filter) {
      const img = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      if (gl.isContextLost()) throw new Error('context');
      const t = texture(filter);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.texImage2D(gl.TEXTURE_2D, 0, inner, format, gl.UNSIGNED_BYTE, img);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
      const s = [img.width, img.height];
      img.close();
      return [t, s];
    }
    // Программы — отдельно и заранее, пока выбирают уровень; now — уже ждут. share — сколько готово из всего, 0…1
    const all = [pRock, pLife, pr, pSea, pMask, pRays, pPack];
    let sent = 0;
    P.fetch = Q.fetch;
    P.build = now => make(all, now);
    P.share = () => 0.6 * make(all).share + 0.4 * sent;
    // Картинки приходят по одной, с передышкой: игра в это время идёт
    P.load = async () => {
      const programs = P.build(true), f = await Q.fetch();
      await programs;
      for (const [i, name, alpha, lone] of [[0, 's', false], [2, 'c', false], [4, 'h', true], [9, 'r', true], [12, 'b', true], [14, 'f', true], [17, 'y', true, true]]) { // lone — свет уже в краске
        const [p, [w, h]] = await picture(f[i], alpha ? gl.RGBA8 : gl.RGB8, alpha ? gl.RGBA : gl.RGB, gl.LINEAR);
        const l = lone ? null : (await picture(f[i + 1], gl.R8, gl.RED, gl.LINEAR))[0];
        for (const k of lone ? [2] : [0, alpha ? 2 : 1]) {
          const t = tex[name + (k ? 'a' : 'b')] = blank(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR);
          onto(t, w, h);
          gl.useProgram(pPack.p);
          bind(1, p); bind(2, l);
          gl.uniform1i(pPack.u.u_p, 1); gl.uniform1i(pPack.u.u_l, 2); gl.uniform2i(pPack.u.u_n, w, h); gl.uniform1i(pPack.u.u_k, k);
          full();
          bind(0, t); gl.generateMipmap(gl.TEXTURE_2D);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.deleteTexture(p); if (l) gl.deleteTexture(l);
        sent += 1 / 8;
        await pause();
      }
      tex.glow = (await picture(f[6], gl.RGB8, gl.RGB, gl.LINEAR))[0];
      // три расстояния рядом → одна картинка с тремя каналами
      const [fl, [fw, fh]] = await picture(f[7], gl.R8, gl.RED, gl.LINEAR);
      tex.field = blank(fw / 3, fh, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
      const pf = program(VS_FULL, `#version 300 es
        precision highp float; uniform sampler2D u_l; out vec4 o;
        void main() { ivec2 p = ivec2(gl_FragCoord.xy); o = vec4(texelFetch(u_l, p, 0).r, texelFetch(u_l, p + ivec2(${fw / 3}, 0), 0).r, texelFetch(u_l, p + ivec2(${2 * fw / 3}, 0), 0).r, 1.0); }`, true);
      await make([pf]);
      onto(tex.field, fw / 3, fh); gl.useProgram(pf.p); bind(1, fl); gl.uniform1i(pf.u.u_l, 1); full();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteTexture(fl); gl.deleteProgram(pf.p); gl.deleteProgram(pPack.p);
      tex.born = (await picture(f[16], gl.R8, gl.RED, gl.LINEAR))[0];
      tex.rid = (await picture(f[11], gl.RG8, gl.RG, gl.LINEAR))[0];
      tex.id = (await picture(f[8], gl.RG8, gl.RG, gl.NEAREST))[0];
      tex.state = blank(Q.CELLS, 3, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST);
      tex.mask = blank(MASK, MASK, gl.R8, gl.RED, gl.UNSIGNED_BYTE, gl.LINEAR);
      tex.rays = hdr ? blank(RAYS, RAYS, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR) : blank(RAYS, RAYS, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
      bind(0, null);
      P.ready = true;
    };
    P.state = state;
    // До начала кадра: таблица кусков, маска (если что-то выпало) и лучи. src: x, y (px поля), полувысота, сила
    P.prepare = (dirty, src, t) => {
      bind(8, tex.state);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, Q.CELLS, 3, gl.RGBA, gl.UNSIGNED_BYTE, state);
      if (dirty) {
        onto(tex.mask, MASK, MASK); gl.useProgram(pMask.p);
        bind(9, tex.id);
        gl.uniform1i(pMask.u.u_id, 9); gl.uniform1i(pMask.u.u_state, 8);
        bind(0, null); full();
      }
      if (src[3] > 0.004) {
        onto(tex.rays, RAYS, RAYS); gl.useProgram(pRays.p);
        bind(0, tex.mask);
        gl.uniform1i(pRays.u.u_mask, 0); gl.uniform4f(pRays.u.u_src, (src[0] - RX0) / RS, (src[1] - RY0) / RS, src[2] / RS, src[3]); gl.uniform2f(pRays.u.u_t, t, 0);
        full();
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    };
    const lp = new Float32Array(LIGHTS * 4), lc = new Float32Array(LIGHTS * 3);
    // Общее для всех слоёв кадра. env — что знает renderer.js (вид, свет, прожекторы), art — что знает geode-draw.js. Каждая программа получает
    // это в первый раз, когда понадобится в этом кадре
    let env = null, art = null; const told = new Set();
    P.frame = (e, a) => {
      env = e; art = a; told.clear();
      P.px = env.w / 720;                          // точек экрана на px поля
    };
    const use = q => { if (told.has(q)) gl.useProgram(q.p); else { told.add(q); setup(q); } return q.u; };
    function setup(q) {
      const u = q.u;
      gl.useProgram(q.p);
      gl.uniform4fv(u.u_view, env.view); gl.uniform2f(u.u_res, env.w, env.h); gl.uniform2f(u.u_vy, env.vy[0], env.vy[1]);
      gl.uniform1f(u.u_gi, env.gi); gl.uniform3fv(u.u_amb, art.amb); gl.uniform3fv(u.u_key, art.key);
      gl.uniform1i(u.u_ns, env.top.n);
      if (env.top.n) { gl.uniform3fv(u.u_sp, env.top.p); gl.uniform4fv(u.u_sd, env.top.d); gl.uniform3fv(u.u_sc, env.top.c); }
      const n = Math.min(LIGHTS, art.lights.length);
      for (let i = 0; i < n; i++) { const q = art.lights[i]; lp.set([q.x, q.y, q.h, q.r], i * 4); lc.set(q.col, i * 3); }
      gl.uniform1i(u.u_nl, n);
      if (n) { gl.uniform4fv(u.u_lp, lp); gl.uniform3fv(u.u_lc, lc); }
      gl.uniform4fv(u.u_live, art.live); gl.uniform4fv(u.u_touch, art.touch);
      for (const [name, unit] of [['u_id', 9], ['u_state', 8], ['u_field', 7], ['u_glow', 10], ['u_a', 0], ['u_b', 1], ['u_ca', 2], ['u_cb', 12], ['u_ha', 15], ['u_mask', 6], ['u_light', 3]]) if (u[name]) gl.uniform1i(u[name], unit);
    }
    // Слой из n вершин, что лежат в P.data
    P.draw = (mode, n) => {
      if (!n) return;
      if (mode >= Q.FROST) { life(mode, n); return; }
      const u = use(mode === 1 ? pRock : pr), stone = mode === 1 || mode === 3;
      gl.uniform1i(u.u_mode, mode);
      gl.uniform1f(u.u_lod, Math.max(0, Math.log2((mode === 2 ? 2 : mode === 5 ? 1.8 : 1024 / ART.side) / P.px)));
      bind(9, tex.id); bind(8, tex.state); bind(7, tex.field); bind(10, tex.glow);
      bind(0, stone ? tex.sa : mode === 5 ? tex.ra : tex.ha); bind(1, stone ? tex.sb : mode === 5 ? tex.rb : tex.hb); bind(2, mode === 5 ? tex.rid : tex.ca); bind(12, tex.cb); bind(15, tex.ha);
      bind(6, mode === 4 ? tex.rays : tex.mask);
      send(n);
    };
    function send(n) {
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * FL);
      gl.drawArrays(gl.TRIANGLES, 0, n);
    }
    function life(mode, n) {
      const u = use(mode === Q.FROST || mode === Q.BEAST || mode === Q.FRY || mode === Q.INK ? pLife : pSea), [a, b, per] = mode === Q.FROST ? [tex.fa, tex.fb, 2] : mode === Q.FRY ? [tex.ya, tex.fb, 2.2] : [tex.ba, tex.bb, ART.beast.k];
      gl.uniform1i(u.u_mode, mode);
      gl.uniform1f(u.u_lod, Math.max(0, Math.log2(per / P.px)));
      bind(9, tex.id); bind(8, tex.state); bind(0, a); bind(1, b); bind(2, tex.born);
      send(n);
    }
    return P;
  };
})(window.AK);
