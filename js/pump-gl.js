'use strict';
// Водомёт (pump.js) на видеокарте: столб воды, зонт брызг там, где он упёрся, водоворот, которым он пьёт море, и радуга в брызгах самого
// сильного залпа. Всё — ленты и прямоугольники, что складывает pump-draw.js; вид воды считает программа ниже. Пена в столбе
// приклеена к самой воде (v_src.z — сколько её вытекло до этого места), поэтому летит и гнётся вместе с ней.
(function (AK) {
  const G = AK.PumpGL = { JET: 0, CROWN: 1, WHIRL: 2, BOW: 3 };
  const VS = `#version 300 es
  layout(location=0) in vec2 a_pos;
  layout(location=1) in vec4 a_src;
  layout(location=2) in vec4 a_ex;
  uniform vec4 u_view;
  out vec4 v_src, v_ex; out vec2 v_scr;
  void main() {
    v_src = a_src; v_ex = a_ex;
    gl_Position = vec4(a_pos * u_view.xy + u_view.zw, 0.0, 1.0);
    v_scr = gl_Position.xy * 0.5 + 0.5;
  }`;
  const FS = `#version 300 es
  precision highp float;
  in vec4 v_src, v_ex; in vec2 v_scr; // v_src.w — что рисуем
  out vec4 o;
  uniform sampler2D u_light; uniform float u_gi, u_t; uniform vec2 u_vy; uniform vec3 u_amb; // u_vy — какую часть экрана по высоте занимает поле
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + 1.0), f.x), f.y); }
  float fb(vec2 p) { return 0.55 * vn(p) + 0.3 * vn(p * 2.1 + 7.3) + 0.15 * vn(p * 4.3 + 1.7); }
  vec3 tame(vec3 c) { float m = max(c.r, max(c.g, c.b)); return c / (1.0 + 0.45 * m); }
  // Свет поля; e (px) — в какую сторону от точки его брать: левый бок столба освещён слева, правый — справа
  vec3 light(vec2 e) {
    if (u_gi < 0.5) return vec3(0.62, 0.68, 0.74);
    vec2 q = vec2(v_scr.x, v_scr.y * u_vy.x + u_vy.y) + e / vec2(720.0, -960.0);
    vec3 c = textureLod(u_light, clamp(q, 0.02, 0.98), 0.0).rgb;
    return u_amb * 2.2 + 0.1 + c / (1.0 + 0.7 * max(c.r, max(c.g, c.b)));
  }
  // v_src: поперёк, px; высота над ракеткой; вода; v_ex: сколько до верха, сила удара наверху, как давно выключили, толщина
  vec4 jet() {
    float x = v_src.x, y = v_src.y, s = v_src.z, top = v_ex.x, off = v_ex.z, t = u_t;
    float sway = 5.0 * (vn(vec2(s * 0.011, t * 1.7)) - 0.5) * smoothstep(0.0, 120.0, y);
    float w = v_ex.w * (25.0 + 15.0 * exp(-y / 24.0) + 0.016 * y + 34.0 * v_ex.y * exp(-max(top, 0.0) / 20.0));
    float r = abs(x + sway) / w;
    if (r > 1.76) return vec4(0.0);
    float slow = y * 0.016 - t * 8.0;
    float n = fb(vec2(x * 0.085 + 3.0, s * 0.0075)), m = fb(vec2(x * 0.19 - 2.0, slow * 1.7 + 5.0)), e = fb(vec2(x * 0.06 + 9.0, slow));
    float body = 1.0 - smoothstep(0.6, 1.0, r + 1.0 * (e - 0.42) * (0.25 + r));
    float cut = smoothstep(-2.0, 12.0, top + (1.0 - v_ex.y) * (34.0 * vn(vec2(x * 0.13, t * 9.0)) - 26.0));   // рваная голова струи, пока она летит
    float tear = smoothstep(off * 1.3 - 0.3, off * 1.3, 0.55 * n + 0.45 * m + 0.1);                                  // хвост рвётся на клочья
    float foam = smoothstep(0.42, 0.74, 0.6 * n + 0.42 * m + 0.3 * smoothstep(0.3, 0.95, r) + 0.3 * exp(-max(top, 0.0) / 34.0) + 0.3 * exp(-y / 22.0));
    float core = exp(-r * r * 2.6), thread = smoothstep(0.6, 0.74, vn(vec2(x * 0.42 + 4.0 * n, s * 0.0052 + 2.0))) * core; // струи внутри
    vec3 L = mix(light(vec2(-22.0, 0.0)), light(vec2(22.0, 0.0)), smoothstep(-1.0, 1.0, x / w));
    float round = 0.62 + 0.38 * sqrt(max(0.0, 1.0 - min(r, 1.0) * min(r, 1.0)));
    vec3 c = mix(vec3(0.03, 0.4, 0.56), vec3(0.86, 0.98, 1.03), foam) * (0.4 + 0.62 * L) * round;
    c += vec3(0.02, 0.34, 0.42) * core * (1.0 - foam) * 0.6 + vec3(0.6, 0.95, 1.0) * thread * 0.34;
    float mist = 0.3 * smoothstep(0.52, 0.8, e + 0.25 * m) * smoothstep(1.75, 0.8, r); // водяная пыль по бокам
    float al = clamp(max(body * (0.74 + 0.26 * foam), mist), 0.0, 1.0) * cut * tear;
    return vec4(tame(c) * al, al);
  }
  // v_src: от точки удара, px (y вниз); v_ex: сила, поворот шума
  vec4 crown() {
    float x = v_src.x, y = v_src.y, k = v_ex.x, t = u_t;
    y -= 0.0042 * x * x;                                  // разлетелась в стороны и падает
    vec2 d = vec2(x * 0.8, y * 1.25 + 5.0); float e = length(d), reach = 104.0 * k;
    if (y < -11.0 || e > reach * 1.5) return vec4(0.0);
    float a = atan(d.y, d.x);
    float n = fb(vec2(a * 2.6 + v_ex.y, e * 0.036 - t * 5.2)), m = fb(vec2(a * 6.5 - 3.0, e * 0.06 - t * 7.4));
    float den = smoothstep(reach, reach * 0.12, e) * smoothstep(-11.0, 1.0, y);
    float al = smoothstep(0.34, 0.68, 0.6 * n + 0.4 * m + 0.46 * den - 0.16) * den;
    float spray = smoothstep(0.66, 0.8, vn(vec2(a * 15.0, e * 0.1 - t * 13.0))) * smoothstep(reach * 1.5, reach * 0.4, e) * smoothstep(-8.0, 4.0, y) * 0.5; // отдельные капли
    al = clamp(al + spray, 0.0, 1.0) * 0.9;
    vec3 c = mix(vec3(0.2, 0.5, 0.6), vec3(0.8, 0.94, 0.98), smoothstep(0.35, 0.65, m)) * (0.42 + 0.6 * light(vec2(0.0, 10.0)));
    return vec4(tame(c) * al, al);
  }
  // Водоворот вокруг ракетки, видимый сбоку-сверху: рукава пены сходятся к ней спиралью. v_src: от ракетки, px; v_ex: сила, радиус
  vec4 whirl() {
    float x = v_src.x, y = v_src.y / 0.34, r = length(vec2(x, y)), k = v_ex.x, R0 = v_ex.y, u = r / R0;
    float f = atan(y, x) + 3.4 * log(max(r, 4.0) * 0.05) + u_t * 8.5;      // виток затягивается внутрь
    vec2 p = vec2(cos(f), sin(f)), q = vec2(cos(2.0 * f + 0.6), sin(2.0 * f + 0.6));
    float n = fb(p * 1.5 + r * 0.011), m = fb(q * 2.3 + r * 0.035 + 7.0), v = 0.6 * n + 0.45 * m;
    float ring = smoothstep(1.0, 0.45, u), up = smoothstep(-0.2, 0.05, v_src.y / R0);   // дальний край уходит за волну
    float foam = smoothstep(0.46, 0.7, v + 0.16 * (1.0 - u)), thin = smoothstep(0.035, 0.0, abs(v - 0.5)) * 0.4;
    float al = ring * up * (0.34 + 0.6 * max(foam, thin)) * k;
    vec3 c = mix(vec3(0.01, 0.13, 0.22), vec3(0.76, 0.95, 1.0), max(foam, thin)) * (0.5 + 0.5 * light(vec2(0.0, -14.0)));
    return vec4(tame(c) * al, al);
  }
  // Радуга: v_src — от точки под столбом, px; v_ex: яркость, радиус
  vec4 bow() {
    float e = length(v_src.xy), h = (e - v_ex.y) / 30.0;
    if (abs(h) > 0.75) return vec4(0.0); // мимо дуги не считаем
    float a = atan(-v_src.y, v_src.x);
    float k = smoothstep(-0.75, -0.25, h) * smoothstep(0.75, 0.25, h) * v_ex.x * smoothstep(0.1, 0.75, sin(a)) * (0.55 + 0.6 * fb(vec2(a * 3.0, e * 0.02 + u_t * 0.35)));
    vec3 c = clamp(vec3(1.5 - abs(h - 0.55) * 3.2, 1.25 - abs(h) * 3.0, 1.5 - abs(h + 0.5) * 3.0), 0.0, 1.0);
    return vec4(c * k, 0.0);
  }
  void main() {
    int m = int(v_src.w + 0.5);
    o = m == 0 ? jet() : m == 1 ? crown() : m == 2 ? whirl() : bow();
  }`;

  const FL = 10, MAX = 3000; // чисел на вершину; вершин на кадр
  G.painter = (gl, program) => {
    const pr = program(VS, FS), data = new Float32Array(MAX * FL), P = { n: 0 };
    const vao = gl.createVertexArray(), vbo = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    [2, 4, 4].reduce((off, size, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, FL * 4, off * 4); return off + size; }, 0);
    gl.bindVertexArray(null);
    const put = v => { data.set(v, P.n++ * FL); };
    // Четырёхугольник: a, b — один его край, c, d — другой; у каждой вершины x, y, v_src, v_ex
    P.quad = (a, b, c, d) => { if (P.n + 6 <= MAX) for (const v of [a, b, c, b, d, c]) put(v); };
    P.draw = (view, vy, gi, amb, t) => {
      gl.useProgram(pr.p);
      gl.uniform4fv(pr.u.u_view, view);
      gl.uniform1i(pr.u.u_light, 3); gl.uniform1f(pr.u.u_gi, gi); gl.uniform3fv(pr.u.u_amb, amb);
      gl.uniform1f(pr.u.u_t, t); gl.uniform2f(pr.u.u_vy, vy[0], vy[1]);
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, P.n * FL);
      gl.drawArrays(gl.TRIANGLES, 0, P.n);
      P.n = 0;
    };
    return P;
  };
})(window.AK);
