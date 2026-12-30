'use strict';
// Удар воды (splash.js) на видеокарте. Сначала, до сцены, частицы складываются в карту воды: каждая — мягкое пятно, вытянутое по
// полёту; где они рядом, пятна сливаются. Потом, уже среди кирпичей, по карте рисуется вода: где её больше порога — гладкая
// поверхность с кромкой, складками и бликами, где воздух — пена. Отдельная капля и сплошной поток получаются одним и тем же способом.
//   Карта: R — сколько воды, G — сколько в ней воздуха, B — её тон (у каждой частицы свой: из него складки, бегущие с водой),
// A — брызги и пыль перед полем.
(function (AK) {
  const Q = AK.SplashGL = {};
  const VIEW = [0, 0, 720, 960], TW = 720, TH = 960; // какой кусок поля на карте и её размер
  const VS = `#version 300 es
  layout(location=0) in vec4 a_p; // место и скорость
  layout(location=1) in vec4 a_q; // размер, воздух, тон, плотность; у брызг: размер, сила, пыль ли, −1
  out vec2 v_u; flat out vec4 v_w; flat out float v_soft, v_id;
  void main() {
    vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
    float v = length(a_p.zw), m = a_q.w < 0.0 ? 1.0 : 0.0, r, l;
    vec2 d = v > 1.0 ? a_p.zw / v : vec2(0.0, 1.0);
    if (m > 0.5) {
      bool puff = a_q.z > 0.5;
      r = a_q.x * (puff ? 1.0 : 1.9); l = puff ? r : r + v * 0.0055;
      v_w = vec4(0.0, 0.0, 0.0, puff ? a_q.y : a_q.y * 2.6 * sqrt(r / l)); v_soft = puff ? 2.0 : 2.4;
    } else {
      float full = smoothstep(0.35, 0.8, a_q.w);
      r = ${(1.62 * AK.Splash.SPACE).toFixed(2)} * a_q.x * mix(0.58, 1.0, full); l = r + v * mix(0.007, 0.011, full);
      float w = mix(1.0, pow(r / l, 0.7), full);
      v_w = vec4(1.0, max(a_q.y, 0.42 * (1.0 - full) * smoothstep(0.1, 0.3, a_q.z)), a_q.z, 0.0) * w; v_soft = 1.5; // отдельная капля — белая, без тёмной середины
    }
    v_u = c; v_id = a_q.z * 997.0;
    vec2 p = a_p.xy + d * c.x * l + vec2(-d.y, d.x) * c.y * r;
    gl_Position = vec4(p.x / ${VIEW[2]}.0 * 2.0 - 1.0, 1.0 - p.y / ${VIEW[3]}.0 * 2.0, 0.0, 1.0);
  }`;
  const FS = `#version 300 es
  precision mediump float;
  in vec2 v_u; flat in vec4 v_w; flat in float v_soft, v_id; out vec4 o; uniform float u_k;
  float h(float p) { return fract(sin(p * 12.9898) * 43.758); }
  void main() {
    float e = 1.0 - dot(v_u, v_u);
    if (e <= 0.0) discard;
    o = v_w * pow(e, v_soft);
    if (v_w.a == 0.0) { // внутри пятна — пряди вдоль полёта: у каждой своя толщина и свой тон
      float q = v_u.y * 2.2 + v_id, i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);
      float s = mix(h(i), h(i + 1.0), f);
      o.r *= 0.55 + 0.9 * s; o.g *= 0.3 + 1.4 * s * s * 1.6; o.b = o.r * mix(v_w.b / max(v_w.r, 0.01), s, 0.22);
    }
    o *= u_k;
  }`;
  // Сама вода. v_src — место на карте 0…1
  const VS2 = `#version 300 es
  uniform vec4 u_view, u_box; out vec2 v_uv, v_scr;
  void main() {
    vec2 p = mix(u_box.xy, u_box.zw, vec2(gl_VertexID & 1, gl_VertexID >> 1));
    v_uv = vec2(p.x / ${VIEW[2]}.0, 1.0 - p.y / ${VIEW[3]}.0);
    gl_Position = vec4(p * u_view.xy + u_view.zw, 0.0, 1.0);
    v_scr = gl_Position.xy * 0.5 + 0.5;
  }`;
  const FS2 = `#version 300 es
  precision highp float;
  in vec2 v_uv, v_scr; out vec4 o;
  uniform sampler2D u_f, u_light; uniform float u_gi, u_t, u_k; uniform vec2 u_vy; uniform vec3 u_amb;
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + 1.0), f.x), f.y); }
  vec3 light(vec2 e) {
    if (u_gi < 0.5) return vec3(0.62, 0.68, 0.74);
    vec2 q = vec2(v_scr.x, v_scr.y * u_vy.x + u_vy.y) + e / vec2(720.0, -960.0);
    vec3 c = textureLod(u_light, clamp(q, 0.02, 0.98), 0.0).rgb;
    return u_amb * 2.2 + 0.1 + c / (1.0 + 0.7 * max(c.r, max(c.g, c.b)));
  }
  vec4 at(vec2 d) { return texture(u_f, v_uv + d / vec2(${TW}.0, -${TH}.0)) / u_k; }
  void main() {
    vec4 f = at(vec2(0.0));
    float mist = f.a;
    vec4 c = vec4(0.0);
    if (f.r > 0.16) {
      vec4 xa = at(vec2(-1.6, 0.0)), xb = at(vec2(1.6, 0.0)), ya = at(vec2(0.0, -1.6)), yb = at(vec2(0.0, 1.6));
      float m = f.r, tone = f.b / m, air = f.g / m;
      // Поверхность: где воды много — ровная, к кромке заворачивается; складки — от разного тона соседних струй
      vec2 g = vec2(xb.r - xa.r, yb.r - ya.r), s = vec2(xb.b / max(xb.r, 0.05) - xa.b / max(xa.r, 0.05), yb.b / max(yb.r, 0.05) - ya.b / max(ya.r, 0.05));
      m *= 0.8 + 0.4 * vn(v_scr * 230.0 + vec2(0.0, u_t * 17.0)); // кромка рваная
      float a = smoothstep(0.3, 0.46, m), rim = (1.0 - smoothstep(0.4, 0.95, m)) * (0.35 + 0.65 * smoothstep(0.35, 0.7, tone));
      vec3 n = normalize(vec3(-g * (0.55 / (0.35 + m)) - s * 1.9, 0.62));
      vec3 L = min(light(n.xy * 26.0), 1.15);
      // Тон течёт вместе с водой: по его уровням ложатся тонкие пряди. Где они тоньше пикселя, их нет
      float fw = (abs(s.x) + abs(s.y)) * 0.3, k1 = 1.0 - smoothstep(0.012, 0.05, fw), k2 = 1.0 - smoothstep(0.005, 0.022, fw);
      tone += 0.34 * (vn(vec2(tone * 21.0, 3.7)) - 0.5) * k1 + 0.18 * (vn(vec2(tone * 47.0, 8.3)) - 0.5) * k2;
      fw = clamp(fw * (1.0 + 5.0 * k1 + 6.0 * k2), 0.004, 0.2);
      vec3 col = mix(vec3(0.0, 0.16, 0.29), vec3(0.0, 0.74, 0.9), smoothstep(0.4, 0.72, tone));
      float thread = (1.0 - smoothstep(0.0, 0.03 + fw, abs(tone - 0.56))) * smoothstep(0.5, 1.4, m) * min(1.0, 0.045 / fw) * 0.8;
      col *= 0.71 + 0.33 * L;
      float up = dot(n, normalize(vec3(-0.45, -0.65, 0.62))), spec = pow(max(up, 0.0), 26.0);
      float foam = smoothstep(0.32, 0.72, air + 0.34 * (tone - 0.5));
      vec3 white = vec3(0.68, 1.04, 1.13);
      float grain = vn(v_uv * vec2(${VIEW[2]}.0, ${VIEW[3]}.0) * 0.55 + vec2(0.0, u_t * 90.0)); // пена зернистая: светлая с просветами воды
      col = mix(col, white * (0.5 + 0.22 * L) * (0.72 + 0.3 * n.z), foam * (0.4 + 0.55 * grain));
      col = mix(col, white, min(1.0, 0.64 * rim + 0.6 * thread)) + vec3(0.7, 0.95, 1.0) * spec * 0.55 * (1.0 - 0.7 * foam);
      col /= max(1.0, max(col.g, col.b) / mix(0.92, 1.1, thread * (1.0 - foam))); // рядом с яркими кирпичами вода не выгорает в белое пятно
      a *= mix(mix(0.5, 0.86, smoothstep(0.4, 1.5, m)), 0.97, max(foam, max(rim, thread))); // тонкая плёнка прозрачнее
      c = vec4(col * a, a);
    }
    if (mist > 0.004) {
      float k = 0.86 * (1.0 - exp(-mist * 1.4));
      vec3 w = vec3(0.7, 0.97, 1.08) * (0.68 + 0.32 * min(light(vec2(0.0, 8.0)), 1.1)) * (0.94 - 0.1 * k);
      c = vec4(w * k, k) + c * (1.0 - k);
    }
    if (c.a < 0.004) discard;
    o = c;
  }`;

  const FL = 8;
  Q.painter = (gl, program, hdr) => {
    const S = AK.Splash, splat = program(VS, FS), show = program(VS2, FS2), P = { on: false }, MAX = S.MAX + S.SPRAY;
    const data = new Float32Array(MAX * FL), vao = gl.createVertexArray(), vbo = gl.createBuffer(), bare = gl.createVertexArray(), box = new Float32Array(4);
    let tex = null, fb = null;
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FL * 4, i * 16); gl.vertexAttribDivisor(i, 1); }
    gl.bindVertexArray(null);
    const K = hdr ? 1 : 0.16; // без дробных чисел карта вмещает только 0…1
    function make() {
      tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      if (hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, TW, TH, 0, gl.RGBA, gl.HALF_FLOAT, null); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, TW, TH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    }
    // До сцены: частицы — на карту. false — воды нет
    P.prepare = warming => {
      const n = S.n, m = S.m, { x, y, vx, vy, size, air, tone, den, slit, mates, spray, W } = S;
      P.on = false;
      if (!n && !m && !warming) return false;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, o = 0;
      const wide = (a, b, r) => { if (a - r < x0) x0 = a - r; if (a + r > x1) x1 = a + r; if (b - r < y0) y0 = b - r; if (b + r > y1) y1 = b + r; };
      for (let i = 0; i < n; i++, o += FL) {
        data[o] = x[i]; data[o + 1] = y[i]; data[o + 2] = vx[i]; data[o + 3] = vy[i];
        data[o + 4] = size[i] * Math.min(1, 0.45 + S.age[i] * 26); data[o + 5] = air[i]; data[o + 6] = tone[i] * (1 - 0.9 * slit[i]); data[o + 7] = Math.max(0, Math.min(den[i] / S.RHO, mates[i] / 9));
        wide(x[i], y[i], 28);
      }
      for (let i = 0; i < m; i++, o += FL) {
        const q = i * W, t = spray[q + 8] / spray[q + 7], puff = spray[q + 9];
        data[o] = spray[q]; data[o + 1] = spray[q + 1]; data[o + 2] = spray[q + 2]; data[o + 3] = spray[q + 3];
        data[o + 4] = spray[q + 5]; data[o + 5] = spray[q + 4] * (puff === 1 ? Math.min(1, t * 6) * (1 - t) ** 1.5 : 1 - t * t); data[o + 6] = puff === 1 ? 1 : 0; data[o + 7] = -1;
        wide(spray[q], spray[q + 1], spray[q + 5] + 8);
      }
      if (!tex) make();
      box.set([Math.max(0, x0), Math.max(0, y0), Math.min(720, x1), Math.min(960, y1)]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, TW, TH);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(splat.p); gl.uniform1f(splat.u.u_k, K);
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, o);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.max(1, o / FL)); // прогрев: воды ещё нет, а программу собрать пора
      gl.bindVertexArray(null); gl.disable(gl.BLEND);
      return P.on = true;
    };
    P.draw = (view, vy, gi, amb, t) => {
      gl.useProgram(show.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(show.u.u_f, 0); gl.uniform1i(show.u.u_light, 3); gl.uniform1f(show.u.u_gi, gi); gl.uniform1f(show.u.u_t, t); gl.uniform1f(show.u.u_k, K);
      gl.uniform2f(show.u.u_vy, vy[0], vy[1]); gl.uniform3fv(show.u.u_amb, amb); gl.uniform4fv(show.u.u_view, view); gl.uniform4fv(show.u.u_box, box);
      gl.bindVertexArray(bare); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    return P;
  };
})(window.AK);
