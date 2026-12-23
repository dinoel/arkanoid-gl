'use strict';
// Живой фон: море, корабль, сияние. Картина art/tide.webp — неподвижный холст без маленьких кораблей; что на ней чем
// движется, размечено в art/tide-mask.png, а шейдер сдвигает и подсвечивает точки картины. Рисуется в двух местах
// одним и тем же кодом: на холсте #live во всю страницу (меню и края вокруг поля) и в текстуру за полем (renderer.js).
// Пока картинки не загрузились или WebGL нет, на странице остаётся сама картина — <img id="sky">.
(function (AK) {
  const PW = 1774, PH = 887; // размер картины; шейдер считает в её пикселях
  const MASK = 'art/tide-mask.png', FIGHTER = 'art/fighter.webp';

  const VS = `#version 300 es
  in vec2 a_p;
  void main() { gl_Position = vec4(a_p, 0.0, 1.0); }`;

  const FS = `#version 300 es
  precision highp float; precision highp sampler2D;
  out vec4 o;
  uniform sampler2D u_art, u_mask, u_fighter;
  uniform vec2 u_size; uniform vec4 u_rect; // холст в пикселях и какую часть картины (0…1) он показывает
  uniform float u_t, u_lod, u_up, u_fly;    // u_up — холст страницы: y снизу вверх; u_fly — с кораблями и падающими звёздами
  const vec2 S = vec2(${PW}.0, ${PH}.0);
  const float SEA = 690.0; // горизонт
  float h11(float x) { return fract(sin(x * 127.1) * 43758.5453); }
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
  }
  vec3 art(vec2 q) { return textureLod(u_art, q / S, u_lod).rgb; }
  void main() {
    vec2 f = gl_FragCoord.xy / u_size;
    if (u_up > 0.5) f.y = 1.0 - f.y;
    vec2 p = u_rect.xy + f * u_rect.zw, q = p * S;
    float t = u_t, my = clamp(p.y, 0.003, 0.997) * 0.5;
    // верх маски: море, пламя, большой корабль; низ: облака, сияние, звёзды
    vec3 m = textureLod(u_mask, vec2(p.x, my), 0.0).rgb, n = textureLod(u_mask, vec2(p.x, my + 0.5), 0.0).rgb;

    // d — качание (туда и обратно), v — течение (всё время в одну сторону), px картины
    vec2 d = vec2(0.0), v = vec2(0.0);
    float dp = max(q.y - SEA, 0.0) / (S.y - SEA), z = 1.0 / (dp + 0.1), X = (p.x - 0.55) * z; // море в перспективе
    float amp = q.y < SEA ? 5.0 : 1.2 + 10.0 * dp;
    float s1 = sin(z * 8.0 + X * 1.7 + t * 1.15), s2 = sin(z * 5.0 - X * 2.6 + t * 0.85 + 1.3), s3 = sin(X * 4.1 + z * 3.0 - t * 0.7);
    d += m.r * amp * vec2(0.9 * cos(z * 5.0 - X * 2.6 + t * 0.85), 0.55 * s1 + 0.3 * s2 + 0.15 * s3);
    v += m.r * (0.15 + dp) * vec2(-16.0, 24.0);
    v += n.r * vec2(-30.0, 9.0);
    d += n.r * 3.0 * vec2(sin(q.y * 0.02 + t * 0.3), cos(q.x * 0.017 - t * 0.25));
    d.x += n.g * 5.0 * sin(q.y * 0.035 + q.x * 0.012 + t * 0.9);
    // планета: облака на ней и кольцо текут вдоль кольца
    float planet = smoothstep(200.0, 182.0, distance(q, vec2(215.0, 280.0))) * smoothstep(410.0, 380.0, q.y);
    v += planet * vec2(24.0, -10.0);
    // большой корабль висит на двигателях: покачивается и чуть кренится вместе с тем, что рядом
    vec2 r = q - vec2(1500.0, 235.0);
    float hull = 1.0 - smoothstep(0.75, 1.35, length(r / vec2(360.0, 230.0)));
    d -= hull * (vec2(2.2 * sin(t * 0.47), 4.5 * sin(t * 0.71)) + 0.006 * sin(t * 0.53) * vec2(-r.y, r.x));
    v *= 1.0 - m.b;

    // Течение без конца: две копии картины уплывают по очереди, и каждая возвращается на место, пока её не видно
    float a = fract(t * 0.11 + vn(q * 0.006) * 0.8), b = fract(a + 0.5);
    vec2 qa = q + d - v * (a - 0.5), qb = q + d - v * (b - 0.5);
    if (q.y > SEA + 3.0) { qa.y = max(qa.y, SEA + 3.0); qb.y = max(qb.y, SEA + 3.0); }
    vec3 c = mix(art(qa), art(qb), abs(2.0 * a - 1.0));

    float fl = vn(vec2(t * 7.0, 3.0)), fs = vn(vec2(t * 2.6, 9.0));
    // пламя двигателей бьёт вниз струями, облака вокруг него вспыхивают
    float st = vn(vec2(dot(q, vec2(0.97, 0.24)) * 0.16, dot(q, vec2(-0.24, 0.97)) * 0.035 - t * 4.5));
    c *= 1.0 + m.g * (0.55 * (st - 0.4) + 0.35 * (fl - 0.5)) * vec3(0.25, 1.0, 1.5); // тускнея, краснеет
    c += m.g * vec3(0.5, 0.17, 0.03) * smoothstep(0.55, 1.0, st);
    vec2 e = (q - vec2(1450.0, 440.0)) / vec2(190.0, 170.0);
    c *= 1.0 + 0.3 * (fl - 0.5) * exp(-1.4 * dot(e, e));
    c *= 1.0 + n.r * 0.45 * (vn(q * 0.009 + vec2(t * 0.12, -t * 0.05)) - 0.45);
    // дорожка заката и пена мерцают
    float hot = m.r * smoothstep(0.05, 0.35, c.r - c.b), foam = m.r * smoothstep(0.18, 0.5, c.g - c.r);
    c *= 1.0 + hot * (0.95 * (vn(vec2(q.x * 0.035 + t * 0.5, q.y * 0.22 - t * 1.6)) - 0.42) + 0.25 * (fs - 0.5));
    c *= 1.0 + foam * 0.6 * (vn(q * vec2(0.03, 0.06) + vec2(t * 0.5, -t * 0.35)) - 0.42);
    // сияние: широкие складки и тонкие лучи
    c *= mix(1.0, 0.35 + 1.05 * vn(vec2(q.x * 0.016 + t * 0.16, t * 0.1)) + 0.45 * vn(vec2(q.x * 0.06 - t * 0.5, q.y * 0.006)), n.g);
    if (n.b > 0.03) { // звёзды: меняется только то, чем они ярче неба вокруг
      float tw = h21(floor(q / 12.0));
      vec3 star = max(c - textureLod(u_art, q / S, 4.0).rgb, 0.0);
      c += star * min(n.b * 1.5, 1.0) * (1.9 * pow(0.5 + 0.5 * sin(t * (1.2 + 2.0 * tw) + tw * 40.0), 2.0) - 0.75);
    }

    if (u_fly > 0.5) {
      // падающая звезда — раз в 11 с в новом месте
      float k = floor(t / 11.0), u = fract(t / 11.0) * 11.0;
      if (u < 1.2 && q.y < 420.0) {
        vec2 dir = vec2(-0.93, 0.36), w = q - vec2(650.0 + 520.0 * h11(k), 30.0 + 130.0 * h11(k + 0.5)) - dir * u * 430.0;
        float back = -dot(w, dir), side = dot(w, vec2(dir.y, -dir.x));
        c += vec3(0.65, 0.85, 1.0) * step(0.0, back) * smoothstep(110.0, 0.0, back) * exp(-side * side * 0.7) * smoothstep(1.2, 0.7, u) * smoothstep(0.0, 0.15, u);
      }
      // Маленькие корабли вылетают из-за большого и уходят к горизонту, уменьшаясь
      vec2 dir = normalize(vec2(-0.9, 0.4));
      for (int i = 0; i < 4; i++) {
        float fi = float(i), T = 19.0 + 5.0 * fi, u = fract(t / T + 0.13 + 0.37 * fi);
        vec2 from = i == 0 ? vec2(1500.0, -50.0) : i == 1 ? vec2(1790.0, 60.0) : i == 2 ? vec2(1330.0, -40.0) : vec2(1880.0, 150.0);
        float s = mix(1.15, 0.22, u);
        vec2 w = (q - from - dir * 1150.0 * (1.0 - (1.0 - u) * (1.0 - u))) / s;
        w.y += 3.0 * sin(t * 1.3 + fi * 2.0);
        float vis = smoothstep(0.0, 0.05, u) * smoothstep(1.0, 0.72, u) * (1.0 - m.b);
        float back = -dot(w, dir) - 26.0, side = dot(w, vec2(dir.y, -dir.x)) + 3.0;
        c += vec3(1.0, 0.5, 0.18) * vis * step(0.0, back) * exp(-back * 0.018) * exp(-side * side * 0.35) * (0.7 + 0.5 * fl);
        vec2 uv = (w + vec2(46.0, 35.0)) / vec2(102.0, 70.0);
        if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
          vec4 sp = textureLod(u_fighter, uv, 0.0);
          c = mix(c, sp.rgb, sp.a * vis);
        }
      }
    }
    o = vec4(c, 1.0);
  }`;

  // ---------- Картинки ----------
  // Общие для обоих холстов. С диска (file://) браузер не пускает картинки в WebGL — фон остаётся неподвижным.
  const pics = { art: null, mask: null, fighter: null, ok: false };
  const waiting = [];
  function load() {
    if (pics.art || location.protocol === 'file:') return;
    pics.art = document.getElementById('sky');
    if (!pics.art) return;
    const add = src => { const i = new Image(); i.src = src; return i; };
    pics.mask = add(MASK); pics.fighter = add(FIGHTER);
    const all = [pics.art, pics.mask, pics.fighter];
    const ready = i => (i.complete ? (i.naturalWidth ? Promise.resolve() : Promise.reject()) : new Promise((ok, no) => {
      i.addEventListener('load', ok, { once: true }); i.addEventListener('error', no, { once: true });
    }));
    Promise.all(all.map(ready)).then(() => { pics.ok = true; for (const f of waiting.splice(0)) f(); }, () => { /* останется картина */ });
  }

  // ---------- Рисование в чужой или свой WebGL ----------
  // Занимает блоки текстур 8–10 и ничего после себя не включает: вызвавший сам выберет программу, цель и текстуры.
  function painter(gl) {
    let prog = null, u = {}, vao = null, tex = [];
    function shader(type, src) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Sky: ' + gl.getShaderInfoLog(s));
      return s;
    }
    function texture(unit, img, mips) {
      const x = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, x);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      if (mips) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return x;
    }
    function make() {
      prog = gl.createProgram();
      gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
      gl.bindAttribLocation(prog, 0, 'a_p'); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('Sky: ' + gl.getProgramInfoLog(prog));
      for (const n of ['art', 'mask', 'fighter', 'size', 'rect', 't', 'lod', 'up', 'fly']) u[n] = gl.getUniformLocation(prog, 'u_' + n);
      vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
      gl.bindVertexArray(null);
      tex = [texture(8, pics.art, true), texture(9, pics.mask, false), texture(10, pics.fighter, true)];
    }
    return {
      // rect — часть картины [x, y, ширина, высота] в долях; up — цель это холст страницы; fly — с кораблями;
      // parts — только эти прямоугольники цели [x, y, w, h] (y снизу), если остальное всё равно закрыто
      draw(fb, w, h, rect, { up = false, fly = false, parts = null } = {}) {
        if (!pics.ok) return false;
        if (!prog) make();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, w, h); gl.disable(gl.BLEND);
        gl.useProgram(prog); gl.bindVertexArray(vao);
        for (let i = 0; i < 3; i++) { gl.activeTexture(gl.TEXTURE8 + i); gl.bindTexture(gl.TEXTURE_2D, tex[i]); }
        gl.uniform1i(u.art, 8); gl.uniform1i(u.mask, 9); gl.uniform1i(u.fighter, 10);
        gl.uniform2f(u.size, w, h); gl.uniform4fv(u.rect, rect);
        gl.uniform1f(u.t, Sky.time()); gl.uniform1f(u.up, up ? 1 : 0); gl.uniform1f(u.fly, fly ? 1 : 0);
        gl.uniform1f(u.lod, Math.max(0, Math.log2(rect[2] * PW / w)));
        if (parts) {
          gl.enable(gl.SCISSOR_TEST);
          for (const s of parts) { gl.scissor(...s); gl.drawArrays(gl.TRIANGLES, 0, 3); }
          gl.disable(gl.SCISSOR_TEST);
        } else gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindVertexArray(null);
        return true;
      },
    };
  }

  // ---------- Холст страницы ----------
  // Какую часть картины видно при таком экране — те же правила, что у #sky в index.html: на обычном широком экране
  // картина растянута целиком, на узком и на очень широком — обрезана (узкий показывает корабль справа).
  function view(w, h) {
    const k = w / h, pk = PW / PH;
    if (k >= 1.5 && k < 2.5) return [0, 0, 1, 1];
    if (k < pk) { const x = k / pk; return [(1 - x) * 0.79, 0, x, 1]; }
    const y = pk / k; return [0, (1 - y) / 2, 1, y];
  }
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let cv = null, gl = null, paint = null, lost = false, last = 0, seen = '', screen = '';
  // Слабый телефон может не успевать и в меню, где качество игры ещё не подбирается: два раза подряд по 60 кадров
  // реже 24 в секунду — холст вдвое меньше, ещё раз — фон замирает.
  let prev = 0, n = 0, sum = 0, bad = 0;
  function pace(now) {
    const dt = now - prev; prev = now;
    if (dt < 0 || dt > 1000) { n = sum = 0; return; } // вкладка была свёрнута
    sum += dt;
    if (++n < 60) return;
    bad = sum / n > 42 ? bad + 1 : 0; n = sum = 0;
    if (bad > 1) { bad = 0; Sky.tired++; }
  }
  const Sky = AK.Sky = {
    tired: 0, patient: false, // patient — для тестов: не замирать, как бы медленно ни рисовалось
    painter, view, FPS: 30,
    MAX_PX: 1.5e6, // больше точек, чем в самой картине, холсту не нужно
    get ready() { return pics.ok; },
    time: () => performance.now() / 1000,
    calm: () => calm.matches,
    // Зовёт f, когда картинки загружены
    whenReady(f) { if (pics.ok) f(); else waiting.push(f); },
    init(canvas) {
      load();
      cv = canvas;
      gl = cv && cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
      if (!gl) return;
      paint = painter(gl);
      cv.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; Sky.still(); });
      cv.addEventListener('webglcontextrestored', () => { lost = false; paint = painter(gl); });
    },
    // Обратно к неподвижной картине
    still() { if (seen) document.body.classList.remove('living'); seen = ''; },
    // Замереть на последнем кадре (видеокарта не успевает); экран повернули — он уже не подходит, тогда картина
    hold() { if (calm.matches || screen !== innerWidth + 'x' + innerHeight) Sky.still(); },
    // Кадр: fps — не чаще стольких раз в секунду, light — слабая видеокарта, hole — прямоугольник поля на экране
    // [x, y, w, h] в px или null (меню). Под полем не рисуем.
    frame(now, { fps = Sky.FPS, light = false, hole = null } = {}) {
      // Настройку «уменьшить движение» смотрим каждый кадр: событие о её перемене браузер присылает не всегда
      if (calm.matches) { Sky.still(); return; }
      if (!hole && !Sky.patient) pace(now);
      if (Sky.tired > 1) { Sky.hold(); return; }
      if (!gl || lost || !pics.ok || now - last < 1000 / fps - 4) return;
      last = now;
      const W = window.innerWidth, H = window.innerHeight, rect = view(W, H);
      const most = (light ? 0.45 : 1) * Sky.MAX_PX * (hole || Sky.tired ? 0.5 : 1);
      const k = Math.min(window.devicePixelRatio || 1, PH * rect[3] / H * 1.15, Math.sqrt(most / (W * H)));
      const w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k)), key = w + 'x' + h;
      if (seen !== key) { cv.width = w; cv.height = h; }
      let parts = null;
      if (hole && seen === key) {
        const [x0, y0, x1, y1] = [Math.ceil(hole[0] * k), Math.ceil(hole[1] * k), Math.floor((hole[0] + hole[2]) * k), Math.floor((hole[1] + hole[3]) * k)];
        parts = [[0, 0, x0, h], [x1, 0, w - x1, h], [x0, 0, x1 - x0, h - y1], [x0, h - y0, x1 - x0, y0]].filter(s => s[2] > 0 && s[3] > 0);
      }
      try { paint.draw(null, w, h, rect, { up: true, fly: true, parts }); } catch (e) { console.warn(e.message); gl = null; Sky.still(); return; }
      if (!seen) document.body.classList.add('living');
      seen = key; screen = W + 'x' + H;
    },
  };
})(window.AK);
