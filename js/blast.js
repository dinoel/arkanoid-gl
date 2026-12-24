'use strict';
// Взрывы и пыль от разбитых кирпичей. Огонь и дым посчитаны заранее: tools/blast.py моделирует их в объёме и пишет
// кадры в art/blast.webp, а здесь кадры только проигрываются — один прямоугольник на взрыв. Кадров немного, но вместе с
// ними записано, куда всё сдвинется к следующему, поэтому между кадрами картина течёт, а не перескакивает, и в замедлении
// её можно растянуть как угодно. Пока картинка не загрузилась (или страница открыта как файл), рисуются мягкие пятна.
(function (AK) {
  const { U } = AK;
  const ART = 'art/blast.webp';
  // Что лежит в картинке: at — первый кадр каждого варианта, n — кадров, len — длительность, с; кадр номер i снят в
  // момент len · (i / (n − 1)) ^ pow: в начале, где всё быстро, кадры чаще. Кадр обрезан восьмиугольником |x|, |y| < side,
  // |x| + |y| < cut (в половинах стороны) — снаружи пусто, и незачем это рисовать; [у нулевого кадра, прибавка за кадр, предел]
  const FIRE = { at: [0, 28], n: 28, len: 1.4, pow: 1.9, low: 0.04, side: [0.5, 0.034, 0.95], cut: [0.7, 0.06, 1.4] }; // low — на сколько центр ниже середины кадра
  const DUST = { at: [56, 72], n: 16, len: 0.6, pow: 1.5, low: 0, side: [0.6, 0.04, 0.87], cut: [0.78, 0.07, 1.3] };
  const FIRE_R = 122, MAX = 32, CROWD = 12; // px: половина кадра со взрывом; больше MAX сразу не держим, а в гуще (CROWD) пыли за огнём не видно
  const EASE = 0.15; // в замедлении огонь отстаёт от мира на столько: иначе белая вспышка висела бы почти секунду
  const fx = U.rng(20261223); // свои случайные числа: огонь — украшение и на игру не влияет
  const B = AK.Blast = { EASE, rng: fx };

  // ---------- Что горит ----------
  function add(G, b) {
    G.blasts.push(b);
    if (G.blasts.length > MAX) G.blasts.shift();
  }
  // Взрыв; size — во сколько раз больше обычного
  B.boom = (G, x, y, size = 1) => add(G, { x, y, t: 0, set: FIRE, v: (G.blastN = (G.blastN || 0) + 1) % 2, r: FIRE_R * size * fx.range(0.95, 1.1),
    ang: fx.range(-0.35, 0.35), flip: fx() < 0.5 ? -1 : 1, col: null, a: 1 });
  // Пыль цвета кирпича; r — половина кадра, a — плотность
  B.dust = (G, x, y, r, col, a = 1) => G.blasts.length < CROWD && add(G, { x, y, t: 0, set: DUST, v: fx() < 0.5 ? 0 : 1, r, ang: fx.range(0, U.TAU), flip: fx() < 0.5 ? -1 : 1, col, a });
  B.step = (G, dt, full) => {
    if (!G.blasts.length) return;
    for (const b of G.blasts) b.t += dt + EASE * (full - dt);
    G.blasts = G.blasts.filter(b => b.t < b.set.len);
  };
  const frameOf = B.frame = b => Math.min(b.set.n - 1.001, (b.set.n - 1) * (b.t / b.set.len) ** (1 / b.set.pow));

  // ---------- Свет ----------
  // Насколько ярок огонь в момент t: вспышка, потом пламя
  // Как у камеры: белая вспышка, и сразу выдержка короче — иначе разгорающийся шар был бы сплошным белым пятном
  const expose = t => 0.6 * Math.exp(-t * 70) + 0.24 + 1.0 * U.smooth(U.clamp((t - 0.08) / 0.34, 0, 1));
  const heat = t => 1.6 * Math.exp(-t * 26) + Math.exp(-t * 6.5);
  B.gi = G => {
    const R = AK.R;
    for (const b of G.blasts) {
      const k = b.r / FIRE_R, h = heat(b.t);
      if (b.set !== FIRE || h < 0.03) continue;
      const e = 11 * h, warm = Math.min(1, b.t * 7); // остывая, краснеет
      R.color(e, e * (0.72 - 0.34 * warm), e * (0.42 - 0.34 * warm), 1);
      R.disc(b.x, b.y - 14 * k * warm, k * (14 + 26 * Math.min(1, b.t / 0.07)));
    }
  };

  // ---------- Рисунок ----------
  B.draw = G => {
    const R = AK.R;
    if (!G.blasts.length && !R.warming) return;
    // без глобального освещения (gi) отсвет вокруг огня рисуем сами
    for (const b of G.blasts) {
      if (b.set === FIRE) {
        const h = heat(b.t);
        if (!R.gi && h > 0.1) { R.color(1, 0.5, 0.18, Math.min(0.35, 0.22 * (h - 0.1)), 1); R.soft(b.x, b.y, b.r * 1.6); }
      } else if (!R.blastReady) { R.color(b.col[0], b.col[1], b.col[2], 0.5 * Math.max(0, 1 - b.t / 0.14), 1); R.soft(b.x, b.y, b.r * 0.5); }
      if (b.set === FIRE && !R.blastReady) spots(R, b);
    }
    if (!R.blastReady) return;
    for (const b of G.blasts) {
      const c = Math.cos(b.ang) * b.r, s = Math.sin(b.ang) * b.r, up = 2 * b.set.low;
      const f = frameOf(b), size = q => Math.min(q[2], q[0] + q[1] * f);
      R.flip(b.x + s * up, b.y - c * up, c, s, b.flip, b.set.at[b.v] + f, b.col, b.a, expose(b.t), size(b.set.side), size(b.set.cut));
    }
    R.flips();
  };
  // Запасной вид: огненное пятно и дым
  function spots(R, b) {
    const k = b.t / b.set.len, h = heat(b.t);
    R.color(0.1, 0.08, 0.1, 0.4 * (1 - k));
    for (let i = 0; i < 5; i++) R.soft(b.x + 34 * Math.cos(i * 2.4 + b.ang), b.y + 34 * Math.sin(i * 2.4 + b.ang) - 30 * k, b.r * (0.35 + 0.15 * k));
    R.color(1, 0.55, 0.2, Math.min(1, h), 1); R.soft(b.x, b.y, b.r);
  }

  // ---------- Видеокарта ----------
  // В файле одна серая картинка: огонь (0,0; 2048²), дым (2048,0; 2048²), а под ними лентами — свет на дыму (клетки
  // 128, по 32 в ряд) и сдвиг к следующему кадру по x и по y (клетки 64, по 64 в ряд). Перекладываем её в две текстуры с
  // одинаковой раскладкой 8 × 8: u_a — огонь, дым, свет; u_m — сдвиг. Последний ряд — пыль, по 4 кадра в клетке.
  const VS = `#version 300 es
  layout(location=0) in vec2 a_pos; layout(location=1) in vec2 a_uv; layout(location=2) in vec4 a_col; layout(location=3) in float a_f;
  uniform vec4 u_view; uniform sampler2D u_light; uniform float u_gi; uniform vec3 u_amb;
  out vec2 v_uv; out vec4 v_col; out vec3 v_l; flat out float v_f;
  void main() {
    v_uv = a_uv; v_col = a_col; v_f = a_f;
    gl_Position = vec4(a_pos * u_view.xy + u_view.zw, 0.0, 1.0);
    // Дым освещён тем, что вокруг: свет берём в углах кадра. В самой середине огонь сам себе источник, там карта света рваная.
    v_l = u_gi > 0.5 ? u_amb * 1.6 + min(textureLod(u_light, clamp(gl_Position.xy * 0.5 + 0.5, 0.04, 0.96), 0.0).rgb, vec3(1.6))
      : a_col.a < 0.0 ? vec3(0.27, 0.15, 0.1) : vec3(0.44, 0.45, 0.5); // света нет: дым подсвечен своим же огнём
  }`;
  const FS = `#version 300 es
  precision highp float;
  in vec2 v_uv; in vec4 v_col; in vec3 v_l; flat in float v_f; // v_col.a < 0 — огонь (r — выдержка), иначе пыль этого цвета
  out vec4 o;
  uniform sampler2D u_a, u_m;
  vec3 cell(float n) {
    if (n < 55.5) return vec3(mod(n, 8.0), floor(n / 8.0), 1.0) / 8.0;
    n -= 56.0;
    return vec3(mod(n, 16.0), 14.0 + floor(n / 16.0), 1.0) / 16.0;
  }
  vec3 at(vec3 c, vec2 uv) { return textureLod(u_a, c.xy + clamp(uv, 0.01, 0.99) * c.z, 0.0).rgb; }
  vec2 shift(vec3 c) { return (textureLod(u_m, c.xy + clamp(v_uv, 0.02, 0.98) * c.z, 0.0).rg - 0.5) * 0.24; }
  void main() {
    // два соседних кадра, каждый сдвинут туда, где всё окажется в этот миг
    float n = floor(v_f + 1e-3), s = clamp(v_f - n, 0.0, 1.0);
    vec3 c0 = cell(n), c1 = cell(n + 1.0);
    vec3 q = mix(at(c0, v_uv - shift(c0) * s), at(c1, v_uv + shift(c1) * (1.0 - s)), s);
    float a = q.g * abs(v_col.a);
    if (a + q.r < 0.004) discard;
    bool fire = v_col.a < 0.0;
    float f = 4.0 * q.r * q.r * (fire ? v_col.r : 1.0); f /= 1.0 + 0.25 * f;
    float h = sqrt(f);
    // раскалённое — от тёмно-красного до белого; пыль светится цветом кирпича
    vec3 glow = fire ? vec3(1.25 * mix(h, f, 0.8), 0.31 * f * (h + f), 0.2 * f * f * f) : (v_col.rgb * 0.65 * f + 0.1 * f * f * f) * v_col.a;
    vec3 smoke = (fire ? vec3(0.32, 0.31, 0.33) : 0.06 + v_col.rgb * 0.6) * v_l * (0.22 + q.b);
    o = vec4(smoke * a + glow, a);
  }`;
  const FS_PACK = `#version 300 es
  precision highp float;
  in vec2 v_uv; out vec4 o;
  uniform sampler2D u_src; uniform float u_move;
  const vec2 S = vec2(4096.0, 2432.0);
  float strip(vec2 c, vec2 f, float size, float per, float y) { // клетка c из ленты
    float i = c.y * 8.0 + c.x;
    f = clamp(f, 0.5 / size, 1.0 - 0.5 / size);
    return textureLod(u_src, (vec2(0.0, y) + (vec2(mod(i, per), floor(i / per)) + f) * size) / S, 0.0).r;
  }
  void main() {
    vec2 c = floor(v_uv * 8.0), f = fract(v_uv * 8.0);
    if (u_move > 0.5) { o = vec4(strip(c, f, 64.0, 64.0, 2304.0), strip(c, f, 64.0, 64.0, 2368.0), 0.0, 1.0); return; }
    vec2 p = v_uv * 2048.0;
    o = vec4(textureLod(u_src, p / S, 0.0).r, textureLod(u_src, (p + vec2(2048.0, 0.0)) / S, 0.0).r, strip(c, f, 128.0, 32.0, 2048.0), 1.0);
  }`;
  const FL = 9, OCT = 18; // чисел на вершину, вершин на кадр

  // Углы восьмиугольника по кругу: знаки x и y; EDGE — угол на боковой стороне, а не на верхней или нижней
  const CX = [-1, 1, 1, 1, 1, -1, -1, -1], CY = [-1, -1, -1, 1, 1, 1, 1, -1], EDGE = [0, 0, 1, 1, 0, 0, 1, 1];
  const FAN = [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7];

  // Возвращает { ready, take(картинка), quad(…), draw(…) }; контекст пропал — создаётся заново
  B.painter = function (gl, program, full, VS_FULL) {
    const pr = program(VS, FS), pack = program(VS_FULL, FS_PACK), data = new Float32Array(MAX * OCT * FL), P = { ready: false, n: 0 };
    let ta, tm;
    const vao = gl.createVertexArray(), vbo = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    [2, 2, 4, 1].reduce((off, size, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, FL * 4, off * 4); return off + size; }, 0);
    gl.bindVertexArray(null);
    const bind = (unit, tex) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); };
    function texture() {
      const t = gl.createTexture();
      bind(7, t);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      return t;
    }
    P.check = () => { pr.u; };
    P.take = img => {
      if (gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096) return;
      const src = texture(), fb = gl.createFramebuffer();
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, img);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
      const into = (size, format, move) => {
        const t = texture();
        gl.texImage2D(gl.TEXTURE_2D, 0, format, size, size, 0, format === gl.RG8 ? gl.RG : gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        gl.viewport(0, 0, size, size);
        gl.disable(gl.BLEND);
        gl.useProgram(pack.p);
        bind(7, src);
        gl.uniform1i(pack.u.u_src, 7); gl.uniform1f(pack.u.u_move, move);
        full();
        return t;
      };
      ta = into(2048, gl.RGBA8, 0); tm = into(512, gl.RG8, 1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(fb); gl.deleteTexture(src); gl.deleteProgram(pack.p);
      P.ready = true;
    };
    // Кадр f с центром в (x, y); (c, s) — половина стороны, повёрнутая вместе с кадром; col — цвет пыли; null — огонь,
    // и ex — его выдержка; side, cut — чем обрезан
    P.quad = (x, y, c, s, flip, f, col, a, ex, side, cut) => {
      if (P.n >= MAX) return;
      const t = Math.min(side, Math.max(0, cut - side));
      let i = P.n++ * OCT * FL;
      for (const k of FAN) {
        const u = CX[k] * (EDGE[k] ? side : t), v = CY[k] * (EDGE[k] ? t : side);
        data[i] = x + u * c - v * s; data[i + 1] = y + u * s + v * c;
        data[i + 2] = 0.5 + 0.5 * u * flip; data[i + 3] = 0.5 + 0.5 * v;
        data[i + 4] = col ? col[0] : ex; data[i + 5] = col ? col[1] : 0; data[i + 6] = col ? col[2] : 0; data[i + 7] = col ? a : -a;
        data[i + 8] = f;
        i += FL;
      }
    };
    P.draw = (view, gi, amb) => {
      gl.useProgram(pr.p);
      gl.uniform4fv(pr.u.u_view, view);
      bind(7, ta); bind(8, tm);
      gl.uniform1i(pr.u.u_a, 7); gl.uniform1i(pr.u.u_m, 8); gl.uniform1i(pr.u.u_light, 3);
      gl.uniform1f(pr.u.u_gi, gi); gl.uniform3fv(pr.u.u_amb, amb);
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, P.n * OCT * FL);
      gl.drawArrays(gl.TRIANGLES, 0, P.n * OCT);
      P.n = 0;
    };
    return P;
  };

  // Картинка нужна один раз, чтобы отдать её видеокарте; сам файл держим на случай, если видеокарта всё забудет.
  // Раскрывает её браузер в стороне от игры, без заминки.
  let file = null;
  B.load = async take => {
    if (location.protocol === 'file:') return;
    try {
      file = file || await fetch(ART).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); });
      const img = await createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      take(img);
      img.close();
    } catch (e) { console.warn('No explosion frames:', e.message); }
  };
})(window.AK);
