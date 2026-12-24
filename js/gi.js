'use strict';
// Глобальное освещение методом radiance cascades (каскады излучения, А. Санников).
// Сцена освещения рисуется в низком разрешении: rgb — излучение, альфа — заслонка. Jump flooding строит по
// ней поле расстояний до ближайшей поверхности, по которому лучи шагают большими прыжками. Дальше каскады:
// зонды нулевого каскада стоят в каждом текселе и смотрят в 4 стороны на 1 тексель; у каждого следующего
// зонды вдвое реже, направлений вчетверо больше, а отрезок луча вчетверо длиннее — так ближний свет
// считается подробно в пространстве, а дальний — подробно по углу. Слияние сверху вниз (с «билинейной
// поправкой»: луч тянется к каждому из четырёх соседних зондов верхнего каскада) даёт в каждом текселе
// свет, пришедший со всех сторон, — с мягкими тенями и цветными отсветами от всего, что светится.
// Внутрь заслонок свет «затекает» нормированным размытием: так освещаются сами кирпичи и ракетка.
// Мячи в растр не рисуются: маленький яркий диск ловится дискретным числом лучей, и при сдвиге мяча на долю
// текселя свет вокруг мерцал бы на десятки процентов. Вместо этого каждый луч — конус своего направления,
// и для мяча считается точная доля конуса, которую он закрывает: свет меняется плавно. Так же считаются
// прожекторы на стенах, только они прозрачные и светят лишь в свой конус: луч, пришедший к прожектору
// не из этого конуса, света от него не получает.
(function (AK) {
  const GI = { ready: false, quality: 'high', light: null, scene: null, w: 0, h: 0, cascades: 0 };
  // Качество (main.js понижает его, если видеокарта не успевает): разрешение света, кратно 2^(каскадов-1),
  // пропорции поля 3:4
  const QUALITY = { high: [384, 512], medium: [288, 384], low: [192, 256] };
  const R0 = 1;          // длина отрезка луча нулевого каскада, текселей
  const SEED_THR = 0.2;  // с какой яркости излучатель считается поверхностью, на которой луч останавливается
  const BLUR_R = 12;     // радиус нормированного размытия (σ = 5 текселей)
  const SPLIT = 4;       // каскады с этого и дальше — в первом из двух приёмов (GI.begin), ближе — во втором
  const MAXS = 16;       // источников-дисков, которые считаются аналитически; остальные рисуются в растр

  // В поле расстояний достаточно двух каналов RG16F: место ближайшей поверхности в текселях сцены. Пустая точка
  // дальше диагонали поля и самого длинного луча (1024 текселя).
  // Прыжки идут по вдвое более редкой сетке — вчетверо меньше работы; место поверхности при этом хранится точно.
  const FS_SEED = `#version 300 es
  precision highp float; precision highp sampler2D;
  uniform sampler2D u_scene; uniform float u_thr;
  out vec4 o;
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy) * 2;
    vec2 s = vec2(-2048.0);
    for (int k = 0; k < 4; k++) {
      ivec2 q = p + ivec2(k & 1, k >> 1);
      vec4 e = texelFetch(u_scene, q, 0);
      if (e.a > 0.5 || max(e.r, max(e.g, e.b)) > u_thr) { s = vec2(q) + 0.5; break; }
    }
    o = vec4(s, 0.0, 1.0);
  }`;

  // Шаг jump flooding: из 9 кандидатов на расстоянии u_step берём ближайшую поверхность.
  const FS_JFA = `#version 300 es
  precision highp float; precision highp sampler2D;
  uniform sampler2D u_tex; uniform int u_step; uniform ivec2 u_size;
  out vec4 o;
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    vec2 fp = vec2(p) * 2.0 + 1.0;
    vec2 best = texelFetch(u_tex, p, 0).xy;
    float bd = dot(best - fp, best - fp);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      if (x == 0 && y == 0) continue;
      ivec2 q = p + ivec2(x, y) * u_step;
      if (q.x < 0 || q.y < 0 || q.x >= u_size.x || q.y >= u_size.y) continue;
      vec2 s = texelFetch(u_tex, q, 0).xy, d = s - fp;
      float dd = dot(d, d);
      if (dd < bd) { bd = dd; best = s; }
    }
    o = vec4(best, 0.0, 1.0);
  }`;

  // Поле в полном разрешении: ближайший из кандидатов вокруг, а рядом с поверхностью — точный поиск по сцене,
  // иначе луч проскочил бы тонкую стенку или остановился раньше неё.
  const FS_NEXT = `#version 300 es
  precision highp float; precision highp sampler2D;
  uniform sampler2D u_tex; uniform sampler2D u_scene; uniform float u_thr; uniform ivec2 u_size;
  out vec4 o;
  bool surf(ivec2 q) { vec4 e = texelFetch(u_scene, q, 0); return e.a > 0.5 || max(e.r, max(e.g, e.b)) > u_thr; }
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    vec2 fp = vec2(p) + 0.5, best = fp;
    if (surf(p)) { o = vec4(fp, 0.0, 1.0); return; }
    float bd = 1e9;
    ivec2 hp = p >> 1, hs = u_size / 2 - 1;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 s = texelFetch(u_tex, clamp(hp + ivec2(x, y), ivec2(0), hs), 0).xy, d = s - fp;
      float dd = dot(d, d);
      if (dd < bd) { bd = dd; best = s; }
    }
    // В клетке 2×2 запомнено одно место из четырёх: ближе может быть соседнее в ней.
    if (best.x >= 0.0) {
      ivec2 c = (ivec2(best) >> 1) * 2;
      for (int k = 0; k < 4; k++) {
        ivec2 q = c + ivec2(k & 1, k >> 1);
        vec2 s = vec2(q) + 0.5, d = s - fp;
        float dd = dot(d, d);
        if (dd < bd && surf(q)) { bd = dd; best = s; }
      }
    }
    o = vec4(best, 0.0, 1.0);
  }`;

  // Какие источники вообще могут попасть на отрезки зонда каскада: кольцо [t0, t1] вокруг него с запасом
  // на изгиб лучей поправкой; прожектор — только если зонд в его конусе. Это зависит лишь от зонда, а в
  // каскаде каждый зонд повторяется в 4^n блоках направлений, поэтому маска считается заранее, по текселю
  // на зонд; у двух нижних каскадов — по текселю на клетку 4×4 с запасом на её размер. 16 бит маски — в r и g
  // по 8 (точно для half float). Маски всех каскадов лежат в одной текстуре и считаются одним проходом: по
  // четверти на каскады 0, 1, 2, а в последней четверти рядом — 3, 4 и 5 (см. nearAt).
  const FS_NEAR = `#version 300 es
  precision highp float; precision highp int;
  uniform ivec2 u_size; uniform float u_r0;
  uniform int u_ns; uniform vec3 u_src[${MAXS}]; uniform vec4 u_sdir[${MAXS}];
  out vec4 o;
  void main() {
    ivec2 q = ivec2(gl_FragCoord.xy), c = u_size / 4, cell = q / c;
    q -= cell * c;
    int n = cell.y * 2 + cell.x;
    if (n == 3 && q.x * 2 >= c.x) {
      bool last = q.x * 4 >= c.x * 3;
      n = last ? 5 : 4; q.x -= last ? c.x * 3 / 4 : c.x / 2;
    }
    float sp = float(1 << n), g = float(1 << max(n, 2));
    vec2 probe = (vec2(q) + 0.5) * g;
    float p4 = float(1 << (2 * n));
    float t0 = u_r0 * (p4 - 1.0) / 3.0, t1 = u_r0 * (p4 * 4.0 - 1.0) / 3.0;
    float slack = 3.0 * sp + 1.0 + (g - sp) * 0.7072;
    int near = 0;
    for (int i = 0; i < ${MAXS}; i++) {
      if (i >= u_ns) break;
      vec2 v = probe - u_src[i].xy;
      float D = length(v), r = abs(u_src[i].z);
      if (D + r <= t0 - slack || D - r >= t1 + slack) continue;
      vec4 sd = u_sdir[i];
      if (sd.z >= -1.0 && D > r + slack && dot(v, sd.xy) < (sd.z - (r + slack) / D) * D) continue;
      near |= 1 << i;
    }
    o = vec4(float(near & 255), float(near >> 8), 0.0, 1.0);
  }`;

  // Один каскад: трассировка своих лучей и слияние с уже посчитанным каскадом выше. Каскад хранится
  // «предусреднённым»: в текселе — среднее по четырём своим направлениям, которые сливаются в одно
  // направление каскада ниже. Тогда слияние читает один тексель на зонд, текстуры каскадов — размером
  // с сам свет, а нулевой каскад сразу даёт освещённость (среднее по всем направлениям).
  // Раскладка «сначала направление»: текстура разбита на блоки по направлениям, в блоке — сетка зондов.
  const FS_CASC = `#version 300 es
  precision highp float; precision highp sampler2D; precision highp int;
  uniform sampler2D u_jfa; uniform sampler2D u_scene; uniform sampler2D u_up; uniform sampler2D u_near;
  uniform ivec2 u_size; uniform ivec2 u_nat; uniform int u_n; uniform int u_top; uniform float u_r0; uniform vec3 u_sky;
  // источники-диски: центр и радиус в текселях (радиус < 0 — прозрачный источник), излучение и направленность:
  // xy — ось конуса, z и w — косинусы его внешнего и внутреннего края (z < -1 — светит во все стороны)
  uniform vec3 u_src[${MAXS}]; uniform vec3 u_scol[${MAXS}]; uniform vec4 u_sdir[${MAXS}];
  out vec4 o;
  const float PI = 3.14159265359, TAU = 6.28318530718;
  // С какого каскада четыре луча поправки (см. main) нужны не всем и с какого — никому
  const int MID = 3, FAR = 4;

  // GLSL ES 3.00 не имеет findLSB. Для маски из 16 бит младшая единица —
  // точная степень двойки, её индекс равен порядку float без смещения.
  int firstBit(int mask) { return (floatBitsToInt(float(mask & -mask)) >> 23) - 127; }

  // Растровая сцена: шагаем по полю расстояний от a по dir не дальше len, первый шаг — step0. Возвращает путь до
  // поверхности (len — ни во что не упёрлись) и её свет.
  float trace(vec2 a, vec2 dir, float len, float step0, out vec3 lit) {
    vec2 sz = vec2(u_size), surface = vec2(-1.0);
    float t = step0;
    for (int i = 1; i < 40 && t < len; i++) {
      vec2 p = a + dir * t;
      if (p.x < 0.0 || p.y < 0.0 || p.x >= sz.x || p.y >= sz.y) break;
      vec2 s = texelFetch(u_jfa, ivec2(p), 0).xy;
      float d = length(s - p);
      if (d < 1.0) { surface = s; break; }
      t += max(d - 0.75, 0.5);
    }
    lit = vec3(0.0);
    // Берём цвет в точке попадания один раз, вне цикла трассировки.
    if (surface.x < 0.0) return len;
    vec4 e = texelFetch(u_scene, ivec2(surface), 0);
    lit = e.rgb / max(e.a, 0.25);
    return t;
  }
  // Источники-диски на отрезке от a по dir до end (длина всего отрезка — len): rgb — их свет, a — какую долю
  // света из-за них они пропускают.
  // Луч — конус с полушириной h (радиан), который начался за t0 текселей до a; bm — битовая маска мячей,
  // которые могут в него попасть.
  vec4 lamps(vec2 a, vec2 dir, float end, float h, float t0, int bm) {
    // cv — доля конуса, которую закрывает диск; считаем её вдоль самого луча (с поправкой
    // он чуть повёрнут) — тогда на стыке с каскадом выше ширина нашего конуса равна суммарной ширине его
    // четырёх. Кому из каскадов достаётся диск, решаем не скачком, а по доле его протяжённости вдоль луча,
    // попавшей на наш отрезок (у непрозрачного — делённой на то, что не забрали каскады ниже): в сумме
    // выходит ровно cv, без разрывов.
    vec3 rad = vec3(0.0);
    float T = 1.0;
    vec2 apex = a - dir * t0;
    for (; bm != 0; bm &= bm - 1) {
      int i = firstBit(bm);
      float r = abs(u_src[i].z);
      bool opaque = u_src[i].z > 0.0;
      vec4 sd = u_sdir[i];
      float sp = sd.z < -1.0 ? 1.0 : smoothstep(sd.z, sd.w, -dot(dir, sd.xy)); // свет идёт к зонду, против луча
      if (sp <= 0.0 && !opaque) continue;
      float tc = dot(u_src[i].xy - a, dir);
      if (tc - r >= end || tc + r <= 0.0) continue; // диск целиком за концом отрезка или до его начала
      float wb = u_n == 0 ? 0.0 : clamp((r - tc) / (2.0 * r), 0.0, 1.0); // доля до начала отрезка
      float we = clamp((end - tc + r) / (2.0 * r), 0.0, 1.0);             // до конца отрезка
      vec2 cq = u_src[i].xy - apex;
      float D = length(cq), cr = cq.x * dir.y - cq.y * dir.x, cd = dot(cq, dir), cv = 1.0;
      if (D > r || !opaque) {
        if (D > r && cd > 0.0 && abs(cr) > r + D * h) continue; // ось проходит дальше, чем достаёт конус
        float al = D > r ? asin(r / D) : 0.5 * PI;              // угловой радиус диска
        float dd = D > 1e-4 ? atan(cr, cd) : 0.0;               // и угол его центра от оси
        cv = max(0.0, min(h, dd + al) - max(-h, dd - al)) / (2.0 * h);
        // Внутри прозрачного диска покрытие плавно доходит до полного к центру. Иначе на краю скачок: снаружи
        // диск виден лишь в половине направлений, а внутри сразу во всех.
        if (D <= r) cv = mix(1.0, cv, D / r);
      }
      if (!opaque) { rad += T * (we - wb) * cv * sp * u_scol[i]; continue; }
      float c = (we - wb) * cv / max(1.0 - wb * cv, 1e-3);
      rad += T * c * sp * u_scol[i];
      T *= 1.0 - c;
    }
    return vec4(rad, T);
  }
  // Свет каскада выше: среднее четырёх соседних зондов с билинейными весами — одной выборкой
  vec3 above(ivec2 ub, vec2 g, ivec2 pg1) {
    return textureLod(u_up, (vec2(ub) + clamp(g, vec2(0.0), vec2(pg1 - 1)) + 0.5) / vec2(u_size), 0.0).rgb;
  }

  void main() {
    ivec2 tc = ivec2(gl_FragCoord.xy);
    // Последний проход сразу готовит освещённость для нормированного размытия.
    float free = u_n == 0 ? 1.0 - clamp(texelFetch(u_scene, tc, 0).a, 0.0, 1.0) : 1.0;
    if (free == 0.0) { o = vec4(0.0); return; }
    int sp = 1 << u_n;                      // шаг зондов, текселей; столько же блоков по стороне текстуры
    ivec2 pg = u_size / sp;
    ivec2 blk = tc / pg, pi = tc - blk * pg;
    int dp = blk.y * sp + blk.x;            // направление каскада ниже, в которое сольются наши четыре
    float nd = float(4 << (2 * u_n));       // своих направлений: 4^(n+1)
    vec2 probe = (vec2(pi) + 0.5) * float(sp);
    float p4 = float(1 << (2 * u_n));
    float t0 = u_r0 * (p4 - 1.0) / 3.0, t1 = u_r0 * (p4 * 4.0 - 1.0) / 3.0;
    // четыре соседних зонда каскада выше и их билинейные веса
    int sp1 = sp * 2;
    ivec2 pg1 = u_size / sp1;
    vec2 g = probe / float(sp1) - 0.5;
    vec2 bf = floor(g), f = g - bf;
    ivec2 b0 = ivec2(bf);
    // Какие источники могут попасть на отрезки этого зонда (см. FS_NEAR), и какие из них лежат близко
    // к оси каждого направления; slack — запас на изгиб лучей поправкой.
    float slack = 1.5 * float(sp1) + 1.0;
    ivec2 nm = ivec2(texelFetch(u_near, u_nat + (pi >> max(0, 2 - u_n)), 0).rg);
    int near = nm.x | (nm.y << 8);
    // Четыре направления одного зонда проверяем вместе. Положение и
    // расстояние до диска не зависят от того, в какую сторону смотрим.
    float h = PI / nd;
    vec4 ang = TAU * (float(dp * 4) + vec4(0.5, 1.5, 2.5, 3.5)) / nd;
    vec4 dx = cos(ang), dy = sin(ang);
    ivec4 masks = ivec4(0);
    for (int mask = near; mask != 0; mask &= mask - 1) {
      int i = firstBit(mask);
      vec2 cp = u_src[i].xy - probe;
      float r = abs(u_src[i].z) + slack;
      vec4 along = cp.x * dx + cp.y * dy, across = cp.x * dy - cp.y * dx;
      bvec4 ahead = greaterThan(along, vec4(-r));
      bvec4 close = lessThan(abs(across), vec4(r + length(cp) * h));
      masks |= (ivec4(ahead) & ivec4(close)) << i;
    }
    vec3 sum = vec3(0.0);
    for (int c = 0; c < 4; c++) {
      int d = dp * 4 + c;
      vec2 dir = vec2(dx[c], dy[c]);
      vec2 a = probe + dir * t0;
      int bm = masks[c];
      // Начало одно на четыре отрезка. За полем растровая трассировка
      // заканчивается сразу, но аналитические источники ещё нужно проверить.
      float step0 = 1e4;
      if (all(greaterThanEqual(a, vec2(0.0))) && all(lessThan(a, vec2(u_size)))) {
        vec4 seed = texelFetch(u_jfa, ivec2(a), 0);
        float dist = length(seed.xy - a);
        if (dist < 1.0) {
          // При tHit = 0 диск не даёт света (we == wb), кроме нулевого
          // каскада: там wb = 0, и диск может перекрывать начало луча.
          if (u_n > 0 || bm == 0) {
            vec4 e = texelFetch(u_scene, ivec2(seed.xy), 0);
            sum += e.rgb / max(e.a, 0.25);
            continue;
          }
          step0 = 0.0;
        } else step0 = max(dist - 0.75, 0.5);
      }
      ivec2 ub = ivec2(d % sp1, d / sp1) * pg1;
      float len = t1 - t0;
      vec3 e = vec3(0.0);
      // Дальние каскады: один луч на направление. Самый верхний просто собирает свет, а под ним четыре луча
      // поправки (см. ниже) ничего не меняют: дальше почти всё уже за краем поля.
      if (u_n >= FAR) {
        float end = trace(a, dir, len, step0, e);
        vec4 r = bm == 0 ? vec4(0.0, 0.0, 0.0, 1.0) : lamps(a, dir, end, h, t0, bm);
        if (end == len && r.a > 0.0) e = u_top == 1 ? u_sky : above(ub, g, pg1);
        sum += r.rgb + r.a * e;
        continue;
      }
      // «билинейная поправка»: луч тянется к концу отрезка каждого из соседних зондов выше.
      // Без неё вокруг маленьких ярких источников на границах каскадов проступают кольца.
      // Поправка сдвигает конец максимум на 0.75 шага по каждой оси.
      // Если первый прыжок покрывает даже самый длинный отрезок, все
      // четыре луча свободны и верхний каскад можно прочитать за один раз.
      // 1.061 — округлённая вверх длина диагонали квадрата со стороной 0.75.
      if (bm == 0 && step0 >= len + 1.061 * float(sp1)) { sum += above(ub, g, pg1); continue; }
      // В каскаде MID поправка нужна только лучам, на пути которых есть источник-диск; остальным хватает одного.
      if (u_n >= MID && bm == 0) {
        sum += trace(a, dir, len, step0, e) == len ? above(ub, g, pg1) : e;
        continue;
      }
      float cut = 0.0;
      if (step0 > 0.0) {
        // Четыре луча выходят из одной точки и расходятся понемногу, поэтому сначала идём одним общим конусом: пока
        // он ни за что не задел, свободны все четыре. Дошёл до конца — верхний каскад читаем за раз, задел — дальше
        // каждый луч идёт сам, но уже с этого места (cut — пройденная доля отрезка).
        float wide = 1.061 * float(sp1) / len, s = min(step0 / (1.0 + wide), len);
        for (int i = 0; i < 24 && s < len; i++) {
          vec2 p = a + dir * s;
          if (p.x < 0.0 || p.y < 0.0 || p.x >= float(u_size.x) || p.y >= float(u_size.y)) break;
          float dist = length(texelFetch(u_jfa, ivec2(p), 0).xy - p) - 1.0, to = (s + dist) / (1.0 + wide);
          if (to < s + 0.75) break;
          s = to;
        }
        cut = min(s / len, 1.0);
        if (cut == 1.0 && bm == 0) { sum += above(ub, g, pg1); continue; }
      }
      for (int k = 0; k < 4; k++) {
        ivec2 off = ivec2(k & 1, k >> 1);
        ivec2 q = clamp(b0 + off, ivec2(0), pg1 - 1);
        vec2 w2 = mix(1.0 - f, f, vec2(off));
        vec2 dl = (vec2(q) + 0.5) * float(sp1) + dir * t1 - a;
        float ln = length(dl);
        dl /= ln;
        float end = trace(a, dl, ln, max(step0, cut * ln), e);
        vec4 r = bm == 0 ? vec4(0.0, 0.0, 0.0, 1.0) : lamps(a, dl, end, h, t0, bm);
        if (r.a > 0.0) r.rgb += r.a * (end == ln ? texelFetch(u_up, ub + q, 0).rgb : e);
        sum += w2.x * w2.y * r.rgb;
      }
    }
    o = vec4(sum * (0.25 * free), free);
  }`;

  // Размытие по горизонтали и вертикали. Второй проход нужен только
  // внутри заслонок, сразу смешиваем его со светом открытой части.
  // Соседние тексели берём парами, одной линейной выборкой между ними: 13 выборок вместо 25, сумма та же.
  const PAIRS = [];
  for (let i = 1; i <= BLUR_R; i += 2) {
    const a = Math.exp(-(i * i) / 50), b = i < BLUR_R ? Math.exp(-((i + 1) ** 2) / 50) : 0;
    PAIRS.push([(i + b / (a + b)).toFixed(6), (a + b).toFixed(6)]);
  }
  const FS_BLUR = `#version 300 es
  precision highp float; precision highp sampler2D;
  uniform sampler2D u_tex; uniform sampler2D u_flu;
  uniform ivec2 u_dir; uniform ivec2 u_size;
  out vec4 o;
  void main() {
    vec4 f = vec4(0.0);
    if (u_dir.y != 0) {
      f = texelFetch(u_flu, ivec2(gl_FragCoord.xy), 0);
      if (f.a == 1.0) { o = f; return; }
    }
    vec2 e = 1.0 / vec2(u_size), p = gl_FragCoord.xy * e, d = vec2(u_dir) * e;
    vec4 s = textureLod(u_tex, p, 0.0);
${PAIRS.map(([x, w]) => `    s += ${w} * (textureLod(u_tex, p + d * ${x}, 0.0) + textureLod(u_tex, p - d * ${x}, 0.0));`).join('\n')}
    if (u_dir.y == 0) { o = s; return; }
    vec3 inside = s.a > 1e-5 ? s.rgb / s.a : vec3(0.0);
    o = vec4(f.rgb + (1.0 - f.a) * inside, 1.0);
  }`;

  // Отладка: показать промежуточную текстуру на весь экран
  const FS_SHOW = `#version 300 es
  precision highp float; precision highp sampler2D;
  in vec2 v_uv; out vec4 o;
  uniform sampler2D u_tex; uniform int u_mode; uniform float u_exp; uniform vec2 u_size;
  void main() {
    vec4 s = texture(u_tex, v_uv);
    vec3 c = u_mode == 2 ? vec3(s.a) : u_mode == 3 ? vec3(s.x > 0.0 ? length(s.xy - v_uv * u_size) / 64.0 : 1.0) : s.rgb * u_exp;
    o = vec4(c / (1.0 + c), 1.0);
  }`;

  let gl, full, T = null;
  const P = {};

  function tex(w, h, linear, rg = false) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, rg ? gl.RG16F : gl.RGBA16F, w, h, 0, rg ? gl.RG : gl.RGBA, gl.HALF_FLOAT, null);
    const f = linear ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('GI: no float target');
    return { tex: t, fb, w, h };
  }
  // Каждый проход закрашивает цель целиком. Очистка перед ним говорит телефону, что прежнее содержимое не нужно, —
  // иначе он сначала перечитает его из общей памяти.
  function to(t) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.viewport(0, 0, t.w, t.h); gl.clear(gl.COLOR_BUFFER_BIT); }
  function src(unit, t) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t.tex); }
  function use(p) { gl.useProgram(p.p); return p.u; }

  GI.init = function (ctx, program, fullFn, vsFull, quality = GI.quality) {
    gl = ctx; full = fullFn;
    T = half = null; // после потери контекста (renderer.js) прежних целей уже нет
    P.seed = program(vsFull, FS_SEED);
    P.jfa = program(vsFull, FS_JFA);
    P.next = program(vsFull, FS_NEXT);
    P.near = program(vsFull, FS_NEAR);
    P.casc = program(vsFull, FS_CASC);
    P.blur = program(vsFull, FS_BLUR);
    P.show = program(vsFull, FS_SHOW);
    GI.setQuality(quality);
    GI.ready = true;
  };
  // Все ли программы собрались: не собралась — ошибка (renderer.js R.settle)
  GI.check = () => { for (const k in P) P[k].u; };

  GI.setQuality = function (q) {
    if (T && GI.quality === q) return;
    if (T) for (const k in T) { gl.deleteTexture(T[k].tex); gl.deleteFramebuffer(T[k].fb); }
    const [w, h] = QUALITY[q];
    GI.quality = q; GI.w = w; GI.h = h;
    // каскадов столько, чтобы самый дальний доставал через всю диагональ
    let n = 1;
    while ((R0 * (Math.pow(4, n) - 1)) / 3 < Math.hypot(w, h)) n++;
    GI.cascades = n;
    T = {
      scene: tex(w, h, false), jfaA: tex(w / 2, h / 2, false, true), jfaB: tex(w / 2, h / 2, false, true), jfa: tex(w, h, false, true),
      cA: tex(w, h, true), cB: tex(w, h, true),
      light: tex(w, h, true),
    };
    GI.scene = T.scene; GI.light = T.light; GI.jfa = T.jfa;
    half = null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  // Источники-диски на этот кадр: координаты в текселях сцены освещения. false — мест нет, рисуй в растр.
  // Прожектор: ax, ay — ось (единичная), cosOut и cosIn — косинусы внешнего и внутреннего края конуса.
  const srcPos = new Float32Array(MAXS * 3), srcCol = new Float32Array(MAXS * 3), srcDir = new Float32Array(MAXS * 4);
  GI.ns = 0;
  GI.addLight = function (x, y, r, er, eg, eb, opaque, ax, ay, cosOut, cosIn) {
    if (GI.ns >= MAXS) return false;
    const k = GI.ns, i = k * 3, j = k * 4;
    GI.ns++;
    srcPos[i] = x; srcPos[i + 1] = y; srcPos[i + 2] = opaque ? r : -r;
    srcCol[i] = er; srcCol[i + 1] = eg; srcCol[i + 2] = eb;
    if (cosOut === undefined) { srcDir[j] = 0; srcDir[j + 1] = 0; srcDir[j + 2] = -2; srcDir[j + 3] = -1; }
    else { srcDir[j] = ax; srcDir[j + 1] = ay; srcDir[j + 2] = cosOut; srcDir[j + 3] = cosIn; }
    return true;
  };

  // Где в текстуре масок лежит каскад n (см. FS_NEAR); cw, ch — четверть сцены
  const nearAt = (n, cw, ch) => (n < 4 ? [(n & 1) * cw, (n >> 1) * ch] : [cw * (n === 4 ? 1.5 : 1.75), ch]);

  // Свет считается в два приёма: begin — поле расстояний, маски и дальние каскады, finish — ближние каскады и
  // размытие. Работы в них примерно поровну, и видеокарте можно дать её в разных кадрах (renderer.js): вместо
  // одного тяжёлого кадра из двух выходят два одинаковых. Пока finish не отработал, GI.light — прежний, целый.
  let half = null; // начатый расчёт: { cur, up, near, sky }
  Object.defineProperty(GI, 'pending', { get: () => !!half });
  GI.compute = sky => { GI.begin(sky); GI.finish(); };
  function cascades(from, till) {
    const w = GI.w, h = GI.h, u = use(P.casc);
    gl.uniform1i(u.u_jfa, 0); gl.uniform1i(u.u_scene, 1); gl.uniform1i(u.u_up, 2); gl.uniform1i(u.u_near, 3);
    gl.uniform2i(u.u_size, w, h); gl.uniform1f(u.u_r0, R0); gl.uniform3fv(u.u_sky, half.sky);
    gl.uniform3fv(u.u_src, srcPos); gl.uniform3fv(u.u_scol, srcCol); gl.uniform4fv(u.u_sdir, srcDir);
    src(0, T.jfa); src(1, T.scene); src(3, half.near);
    for (let n = from; n >= till; n--) {
      to(half.cur); src(2, half.up);
      gl.uniform2i(u.u_nat, ...nearAt(n, w / 4, h / 4));
      gl.uniform1i(u.u_n, n); gl.uniform1i(u.u_top, n === GI.cascades - 1 ? 1 : 0);
      full();
      [half.cur, half.up] = [half.up, half.cur];
    }
  }
  GI.begin = function (sky) {
    const w = GI.w, h = GI.h;
    let u;
    // поверхности
    u = use(P.seed); to(T.jfaA); src(0, T.scene);
    gl.uniform1i(u.u_scene, 0); gl.uniform1f(u.u_thr, SEED_THR);
    full();
    // jump flooding на половинной сетке, потом поле в полном разрешении
    u = use(P.jfa); gl.uniform1i(u.u_tex, 0); gl.uniform2i(u.u_size, w / 2, h / 2);
    let a = T.jfaA, b = T.jfaB;
    for (let st = 1 << Math.ceil(Math.log2(Math.max(w, h) / 2) - 1); st >= 1; st >>= 1) {
      to(b); src(0, a); gl.uniform1i(u.u_step, st); full();
      [a, b] = [b, a];
    }
    u = use(P.next); to(T.jfa); src(0, a); src(1, T.scene);
    gl.uniform1i(u.u_tex, 0); gl.uniform1i(u.u_scene, 1); gl.uniform1f(u.u_thr, SEED_THR); gl.uniform2i(u.u_size, w, h);
    full();
    // маски источников для зондов всех каскадов; буфер прыжков больше не нужен
    const near = b;
    u = use(P.near); to(near);
    gl.uniform2i(u.u_size, w, h); gl.uniform1f(u.u_r0, R0); gl.uniform1i(u.u_ns, GI.ns);
    gl.uniform3fv(u.u_src, srcPos); gl.uniform4fv(u.u_sdir, srcDir);
    full();
    // каскады сверху вниз
    half = { cur: T.cA, up: T.cB, near, sky };
    cascades(GI.cascades - 1, SPLIT);
  };
  GI.finish = function () {
    if (!half) return;
    cascades(SPLIT - 1, 0);
    // Нулевой каскад лежит в up, буфер старшего свободен для размытия.
    const flu = half.up, blur = half.cur;
    const u = use(P.blur); gl.uniform1i(u.u_tex, 0); gl.uniform2i(u.u_size, GI.w, GI.h);
    gl.uniform1i(u.u_flu, 1); src(1, flu);
    to(blur); src(0, flu); gl.uniform2i(u.u_dir, 1, 0); full();
    to(T.light); src(0, blur); gl.uniform2i(u.u_dir, 0, 1); full();
    half = null;
  };

  // Отладочный вывод на экран: mode 0 — свет, 1 — излучение сцены, 2 — заслонки, 3 — поле расстояний
  GI.show = function (mode, exposure) {
    const u = use(P.show);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    src(0, mode === 0 ? T.light : mode === 3 ? T.jfa : T.scene);
    gl.uniform1i(u.u_tex, 0); gl.uniform1i(u.u_mode, mode); gl.uniform1f(u.u_exp, exposure || 1);
    gl.uniform2f(u.u_size, GI.w, GI.h);
    full();
  };

  AK.GI = GI;
})(window.AK);
