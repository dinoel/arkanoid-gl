'use strict';
// Морское дно под полем (js/deep.js): считает риф трассировкой лучей и кладёт в art/reef.webp и art/reef-mask.webp.
//   node tools/reef.cjs [папка] [ширина] [сглаживание] — без папки пишет в art/; для черновика: node tools/reef.cjs /tmp/reef 540 1
// Картина — 7.2 × 6.4 единиц (720 × 640 px поля), прижата к низу экрана. Маска: r — насколько это место качается
// в воде, g — сколько на него падает света сверху (по нему в игре бегут блики), b — светится само.
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const [dir = path.resolve(__dirname, '../art'), W = 1080, AA = 2] = process.argv.slice(2);
const w = +W, h = Math.round(w * 640 / 720), aa = +AA;

const FS = `#version 300 es
precision highp float;
layout(location=0) out vec4 o; layout(location=1) out vec4 om;
uniform vec2 u_res; uniform vec2 u_jit;
const float TAU = 6.2831853;
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float h11(float x) { return fract(sin(x * 127.1) * 43758.5453); }
float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
float gyr(vec3 p) { return dot(sin(p), cos(p.yzx)); }
float smin(float a, float b, float k) { float q = max(k - abs(a - b), 0.0) / k; return min(a, b) - q * q * k * 0.25; }
float cap(vec3 p, vec3 a, vec3 b, float r) { vec3 q = p - a, d = b - a; float t = clamp(dot(q, d) / dot(d, d), 0.0, 1.0); return length(q - d * t) - r; }
float box(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
float ell(vec3 p, vec3 r) { float a = length(p / r), b = length(p / (r * r)); return a * (a - 1.0) / max(b, 1e-3); }

vec2 res; // x — расстояние, y — материал
void put(float d, float id) { if (d < res.x) res = vec2(d, id); }

float rock(vec3 p, vec3 c, vec3 r) {
  float d = ell(p - c, r);
  if (d > 0.5) return d - 0.2;
  return d - 0.42 * (fbm(p * 1.7 + c) - 0.45) - 0.07 * (vn(p * 9.0) - 0.5);
}
// Ветвистый коралл: каждая ветка раздваивается
float stag(vec3 p, float s, float seed) {
  p /= s;
  float b = length(p - vec3(0.0, 0.75, 0.0)) - 1.25;
  if (b > 0.4) return b * s;
  float d = 1e9, w = 1.0;
  for (int i = 0; i < 6; i++) {
    float t = clamp(p.y / 0.42, 0.0, 1.0);
    d = min(d, (length(p - vec3(0.0, 0.42 * t, 0.0)) - mix(0.085, 0.066, t)) * w);
    p.y -= 0.36;
    p.xz *= rot(0.9 + seed + float(i) * 1.7);
    p.x = abs(p.x) - 0.01; p.z = p.z + 0.02;
    p.xy *= rot(0.50 + 0.13 * sin(seed * 3.0 + float(i) * 2.1)); p.zy *= rot(0.26 * sin(seed + float(i) * 4.0));
    p /= 0.8; w *= 0.8;
  }
  return d * s * 0.85;
}
// Морской веер: то же дерево, но в одной плоскости
float fan(vec3 p, float s) {
  p /= s; p.z += 0.12 * p.x * p.x;
  float b = box(p - vec3(0.0, 0.9, 0.0), vec3(1.0, 1.0, 0.12), 0.02);
  if (b > 0.25) return b * s;
  vec2 q = p.xy; float d = 1e9, w = 1.0, side = q.x < 0.0 ? 1.0 : -1.0;
  for (int i = 0; i < 8; i++) {
    float t = clamp(q.y / 0.36, 0.0, 1.0);
    d = min(d, (length(q - vec2(0.0, 0.36 * t)) - mix(0.034, 0.026, t)) * w);
    q.y -= 0.31; q.x = abs(q.x + 0.05 * sin(float(i) * 2.3)) - 0.004; q *= rot(0.36 + 0.07 * sin(float(i) * 1.9 + s * 9.0) + 0.05 * side); side = -side; q /= 0.83; w *= 0.83;
  }
  return max(d, 0.0) > 0.0 ? length(vec2(max(d, 0.0), p.z)) * s * 0.75 - 0.010 * s : (abs(p.z) - 0.018) * s * 0.75;
}
float tubes(vec3 p) {
  float b = length(p - vec3(0.0, 0.55, 0.0)) - 1.05; if (b > 0.4) return b;
  float d = 1e9;
  for (int i = 0; i < 7; i++) {
    float fi = float(i), a = fi * 2.4, hh = 0.55 + 0.75 * h11(fi + 3.0), r = 0.10 + 0.05 * h11(fi + 9.0);
    vec3 q = p - vec3(cos(a), 0.0, sin(a)) * (0.10 + 0.055 * fi);
    q.xy *= rot(0.20 * cos(a)); q.zy *= rot(0.18 * sin(a));
    r *= 0.75 + 0.45 * q.y / hh + 0.05 * sin(q.y * 22.0);
    float l = length(q.xz), wall = abs(l - r * 0.82) - r * 0.16, y = abs(q.y - hh * 0.5) - hh * 0.5;
    d = min(d, length(max(vec2(wall, y), 0.0)) + min(max(wall, y), 0.0) - 0.018);
  }
  return d * 0.7;
}
float table(vec3 p, float r) {
  float l = length(p.xz), a = atan(p.z, p.x);
  float R = r * (1.0 + 0.08 * sin(a * 5.0 + r * 9.0) + 0.04 * sin(a * 11.0));
  float y = p.y - 0.10 * l * l / r;
  float d = length(max(vec2(l - R, abs(y) - 0.035), 0.0)) - 0.03;
  if (d < 0.2) d -= 0.035 * vn(p * 22.0) + 0.02 * vn(p * 9.0);
  return min(d * 0.8, max(cap(p, vec3(0.0, -0.75, 0.0), vec3(0.0, 0.02, 0.0), 0.10 + 0.05 * (p.y + 0.3)), -1.0));
}
float anem(vec3 p) {
  float b = length(p - vec3(0.0, 0.3, 0.0)) - 0.75; if (b > 0.3) return b;
  float d = ell(p - vec3(0.0, 0.10, 0.0), vec3(0.26, 0.2, 0.26));
  for (int k = 0; k < 4; k++) {
    float fk = float(k), n = 7.0 + 4.0 * fk, a = atan(p.z, p.x) + fk * 0.7, id = floor(a / TAU * n + 0.5);
    a -= id * TAU / n;
    vec3 q = vec3(cos(a), 0.0, sin(a)) * length(p.xz); q.y = p.y;
    float j = h11(id + fk * 31.0), l = 0.08 + 0.13 * fk, top = 0.62 - 0.11 * fk + 0.12 * j;
    vec3 m = vec3(l * 1.15, top * 0.55, 0.05 * (j - 0.5)), e = vec3(l * 1.7 + 0.05, top, 0.16 * (j - 0.5));
    d = smin(d, min(cap(q, vec3(l * 0.6, 0.1, 0.0), m, 0.032), min(cap(q, m, e, 0.027), length(q - e) - 0.043)), 0.02);
  }
  return d * 0.65;
}
float kelp(vec3 p, float H, float ph) {
  float bx = 0.24 * sin(p.y * 0.9 + ph), bz = 0.2 * sin(p.y * 0.7 + ph * 2.0);
  p.x -= bx; p.z -= bz;
  float b = max(length(p.xz) - 0.55, p.y - H - 0.3); if (b > 0.5) return b * 0.8;
  float y = clamp(p.y, 0.0, H), d = length(p - vec3(0.0, y, 0.0)) - 0.022;
  float st = 0.26, id = clamp(floor(p.y / st + 0.5), 1.0, floor(H / st));
  for (float k = -1.0; k < 2.0; k += 1.0) {
    float i = clamp(id + k, 1.0, floor(H / st));
    vec3 q = p - vec3(0.0, i * st, 0.0);
    q.xz *= rot(i * 2.2 + ph); q.xy *= rot(-0.75 + 0.3 * sin(i * 1.3 + ph));
    q.y += 0.25 * q.x * q.x;
    d = min(d, ell(q - vec3(0.26, 0.0, 0.0), vec3(0.27, 0.016, 0.062)));
  }
  return d * 0.55;
}
float star5(vec3 p, float r) {
  float a = atan(p.z, p.x), n = TAU / 5.0; a = mod(a + n * 0.5, n) - n * 0.5;
  vec3 q = vec3(cos(a), 0.0, sin(a)) * length(p.xz); q.y = p.y;
  float t = clamp(q.x / r, 0.0, 1.0);
  return (length(q - vec3(t * r, 0.0, 0.0)) - r * mix(0.30, 0.09, t)) * 0.8 - 0.004 * vn(p * 60.0);
}
float sand(vec3 p) {
  float g = 0.16 * fbm(vec3(p.xz * 0.45, 1.0)) - 0.08;
  float rip = sin(p.z * 9.0 + 1.6 * sin(p.x * 1.3) + 3.0 * vn(vec3(p.xz * 1.1, 0.0)));
  return p.y - g - 0.018 * rip - 0.012 * vn(vec3(p.xz * 14.0, 2.0));
}
// Упавший корабль: блюдце с рубкой, полузарытое, с пробоиной
vec2 wreck(vec3 p) {
  p -= vec3(1.9, 1.75, 9.4); p /= 1.25;
  float b = length(p) - 3.0; if (b > 0.6) return vec2(b * 1.25, 9.0);
  p.xy *= rot(-0.42); p.yz *= rot(0.42);
  float l = length(p.xz), a = atan(p.z, p.x);
  float d = ell(p, vec3(2.5, 0.56, 2.5));
  float seg = abs(fract(a / TAU * 18.0) - 0.5);
  d = max(d, -(abs(l - 1.9) - 0.035)) ;
  d += 0.018 * smoothstep(0.46, 0.49, seg) * step(1.0, l);
  d = smin(d, ell(p - vec3(0.0, 0.42, 0.0), vec3(0.95, 0.62, 0.95)), 0.12);
  d = max(d, -(length(p - vec3(-1.35, 0.45, -1.5)) - 0.62 - 0.16 * vn(p * 5.0)));
  vec2 r = vec2(d - 0.03 * (fbm(p * 5.0) - 0.4), 9.0);
  // рёбра в пробоине
  vec3 q = p - vec3(-1.35, 0.1, -1.5); q.xz *= rot(0.75);
  float id = clamp(floor(q.x / 0.26 + 0.5), -2.0, 2.0); q.x -= id * 0.26;
  float rib = max(abs(length(vec2(q.y + 0.25, q.z)) - 0.62) - 0.03, abs(q.x) - 0.03);
  if (rib < r.x) r = vec2(rib, 15.0);
  float ta = (fract(a / TAU * 18.0) - 0.5) * TAU / 18.0;
  vec3 w = vec3(l * cos(ta) - 0.86, p.y - 0.62, l * sin(ta));
  float port = length(w) - 0.085;
  if (port < r.x) r = vec2(port, 16.0);
  r.x *= 1.25; return r;
}
vec2 chest(vec3 p) {
  p -= vec3(1.62, 0.17, 1.3); float b = length(p) - 0.95; if (b > 0.4) return vec2(b, 10.0);
  p.xz *= rot(-0.42); p.xy *= rot(0.08);
  float d = max(box(p, vec3(0.46, 0.22, 0.30), 0.02), -box(p - vec3(0.0, 0.12, 0.0), vec3(0.41, 0.22, 0.25), 0.01));
  vec2 r = vec2(d, 10.0);
  vec3 q = p - vec3(0.0, 0.22, 0.30); q.zy *= rot(1.15); q.z += 0.30;
  float lid = max(max(length(q.yz) - 0.31, -(length(q.yz) - 0.265)), max(-q.y, abs(q.x) - 0.46));
  float ends = max(max(length(q.yz) - 0.31, -q.y), abs(abs(q.x) - 0.44) - 0.025);
  lid = min(lid, ends);
  if (lid < r.x) r = vec2(lid, 10.0);
  float bx = min(abs(abs(p.x) - 0.30), 9.0) - 0.028;
  float band = max(box(p, vec3(0.48, 0.235, 0.315), 0.02), max(bx, -box(p - vec3(0.0, 0.12, 0.0), vec3(0.41, 0.24, 0.25), 0.01)));
  float bandL = max(max(length(q.yz) - 0.325, -(length(q.yz) - 0.26)), max(-q.y, abs(abs(q.x) - 0.30) - 0.028));
  band = min(band, bandL);
  if (band < r.x) r = vec2(band, 13.0);
  float g = ell(p - vec3(0.02, 0.12, 0.0), vec3(0.42, 0.20, 0.27));
  if (g < 0.1) { vec3 c = p * 17.0; vec3 i = floor(c), f = fract(c) - 0.5; f.xy *= rot(h31(i) * 6.0); f.yz *= rot(h31(i + 9.0) * 6.0); g = min(g + 0.02, max(length(f.xz) - 0.52, abs(f.y) - 0.13) / 17.0 + 0.4 * max(g, 0.0)); }
  if (g < r.x) r = vec2(g * 0.6, 11.0);
  return r;
}
vec2 map(vec3 p) {
  res = vec2(sand(p) * 0.8, 0.0);
  // камни
  float k = rock(p, vec3(-3.3, 0.05, 1.5), vec3(1.05, 0.52, 0.8));
  k = smin(k, rock(p, vec3(-1.5, 0.0, 3.0), vec3(1.2, 0.55, 0.8)), 0.2);
  k = smin(k, rock(p, vec3(3.2, 0.05, 2.7), vec3(1.25, 0.62, 0.8)), 0.2);
  k = smin(k, rock(p, vec3(0.55, -0.05, 4.7), vec3(1.4, 0.6, 0.8)), 0.2);
  k = min(k, rock(p, vec3(-0.35, -0.02, 0.95), vec3(0.24, 0.14, 0.2)));
  k = min(k, rock(p, vec3(0.55, -0.02, 0.3), vec3(0.15, 0.10, 0.13)));
  // арка
  vec3 a = p - vec3(-3.1, 0.0, 6.6); a.x *= 0.86;
  float ba = length(a - vec3(0.0, 1.6, 0.0)) - 2.9;
  if (ba < 0.6) {
    float ar = length(vec2(length(a.xy - vec2(0.0, 0.7)) - 1.75, a.z)) - 0.55 - 0.32 * smoothstep(0.8, -0.2, a.y);
    k = min(k, ar * 0.9 - 0.55 * (fbm(p * 1.3 + 4.0) - 0.45) - 0.08 * (vn(p * 7.0) - 0.5));
  } else k = min(k, ba);
  vec3 e = p - vec3(6.4, 0.0, 12.5); float be = length(e - vec3(0.0, 2.2, 0.0)) - 3.3;
  if (be < 0.5) { float sp = min(ell(e - vec3(0.0, 1.0, 0.0), vec3(1.7, 4.2, 1.3)), ell(e - vec3(-1.5, 0.4, 0.4), vec3(1.1, 2.5, 1.0))); k = min(k, sp * 0.8 - 0.9 * (fbm(p * 1.1 + 2.0) - 0.45)); } else k = min(k, be);
  e = p - vec3(-6.9, 0.0, 13.5); be = length(e - vec3(0.0, 2.6, 0.0)) - 3.6;
  if (be < 0.5) { k = min(k, ell(e - vec3(0.0, 0.9, 0.0), vec3(1.9, 5.2, 1.4)) * 0.8 - 0.9 * (fbm(p * 1.1 + 5.0) - 0.45)); } else k = min(k, be);
  put(k * 0.75, 1.0);
  // мозговики
  vec3 q = p - vec3(3.0, 0.22, 0.75); float br = length(q) - 0.42;
  if (br < 0.2) br += 0.022 * smoothstep(-0.35, 0.35, gyr(q * 27.0)) ;
  put(br * 0.7, 2.0);
  q = p - vec3(-1.95, 0.55, 2.35); br = length(q * vec3(1.0, 1.2, 1.0)) - 0.33;
  if (br < 0.2) br += 0.02 * smoothstep(-0.35, 0.35, gyr(q * 31.0));
  put(br * 0.65, 17.0);
  // ветвистые
  put(stag(p - vec3(-0.95, 0.34, 2.7), 1.05, 0.3), 3.0);
  put(stag(p - vec3(3.95, 0.45, 2.2), 0.95, 1.9), 18.0);
  put(stag(p - vec3(-3.85, 0.40, 2.4), 1.15, 4.1), 18.0);
  put(stag(p - vec3(1.75, 0.10, 4.6), 0.95, 2.7), 3.0);
  // столы
  put(table(p - vec3(0.05, 1.12, 4.7), 0.78), 4.0);
  put(table(p - vec3(0.72, 0.80, 4.2), 0.52), 4.0);
  put(table(p - vec3(-0.62, 0.70, 4.3), 0.42), 4.0);
  put(tubes(p - vec3(-3.02, 0.32, 1.15)), 5.0);
  q = p - vec3(2.55, 0.42, 2.75); q.xz *= rot(0.35);
  put(fan(q, 1.15), 6.0);
  q = p - vec3(-2.35, 0.12, 3.9); q.xz *= rot(-0.3);
  put(fan(q, 1.25), 19.0);
  put(anem(p - vec3(-1.62, 0.02, 0.55)), 7.0);
  put(anem((p - vec3(3.35, 0.50, 2.05)) / 0.7) * 0.7, 7.0);
  put(kelp(p - vec3(-4.6, 0.0, 5.2), 4.9, 0.4), 8.0);
  put(kelp(p - vec3(-3.9, 0.0, 6.0), 4.0, 2.2), 8.0);
  put(kelp(p - vec3(-1.2, 0.0, 9.0), 4.6, 5.1), 8.0);
  put(kelp(p - vec3(-0.4, 0.0, 9.8), 3.6, 1.1), 8.0);
  put(kelp(p - vec3(4.75, 0.0, 4.6), 4.3, 3.3), 8.0);
  put(kelp(p - vec3(5.2, 0.0, 5.6), 5.3, 0.9), 8.0);
  put(star5(p - vec3(0.62, 0.03, 0.05), 0.17), 12.0);
  q = p - vec3(-0.62, 0.0, 0.05); q.xz *= rot(0.7); put(star5(q - vec3(0.0, 0.02, 0.0), 0.12), 20.0);
  vec2 w = wreck(p); put(w.x * 0.8, w.y);
  w = chest(p); put(w.x * 0.8, w.y);
  return res;
}
vec3 water(float y) { // цвет толщи: у дна темно, кверху светлее
  float k = clamp(y / 6.4, 0.0, 1.0);
  return mix(vec3(0.008, 0.046, 0.098), vec3(0.020, 0.150, 0.225), pow(k, 0.8));
}
vec3 normal(vec3 p, float e) {
  vec2 h = vec2(1.0, -1.0) * e;
  return normalize(h.xyy * map(p + h.xyy).x + h.yyx * map(p + h.yyx).x + h.yxy * map(p + h.yxy).x + h.xxx * map(p + h.xxx).x);
}
float shadow(vec3 p, vec3 l) { float s = 1.0, t = 0.05; for (int i = 0; i < 26; i++) { float d = map(p + l * t).x; s = min(s, 7.0 * d / t); t += clamp(d, 0.04, 0.35); if (s < 0.02 || t > 5.0) break; } return clamp(s, 0.0, 1.0); }
float occ(vec3 p, vec3 n) { float a = 0.0, k = 1.0; for (int i = 1; i <= 5; i++) { float d = 0.055 * float(i * i) * 0.6 + 0.02; a += (d - map(p + n * d).x) * k; k *= 0.72; } return clamp(1.0 - 1.15 * a, 0.0, 1.0); }

void main() {
  vec2 uv = (gl_FragCoord.xy + u_jit) / u_res;
  vec3 ro = vec3(0.0, 2.1, -14.0), at = vec3((uv.x - 0.5) * 7.2, uv.y * 6.4 - 0.12, 0.0), rd = normalize(at - ro);
  float t = 12.5, far = 40.0; vec2 m = vec2(0.0); bool hit = false;
  for (int i = 0; i < 170; i++) {
    m = map(ro + rd * t);
    if (m.x < 0.0011) { hit = true; break; }
    t += m.x; if (t > far) break;
  }
  vec3 W = water(at.y), c = W, mk = vec3(0.0);
  if (hit) {
    float id = m.y;
    vec3 p = ro + rd * t, n = normal(p, 0.0016 + 0.0002 * (t - 12.5)), v = -rd;
    vec3 al = vec3(0.3), em = vec3(0.0); float tr = 0.0, sway = 0.0, spec = 0.1, glow = 0.0;
    float n1 = fbm(p * 3.1), n2 = vn(p * 17.0);
    if (id < 0.5) { al = mix(vec3(0.30, 0.31, 0.29), vec3(0.48, 0.45, 0.38), n1) * (0.85 + 0.3 * n2); al *= 1.0 + 0.5 * smoothstep(0.80, 0.95, vn(vec3(p.xz * 26.0, 1.0))); }
    else if (id < 1.5) { al = mix(vec3(0.13, 0.15, 0.18), vec3(0.30, 0.30, 0.30), n1);
      float g = smoothstep(0.45, 0.7, vn(p * 2.3 + 3.0)) * smoothstep(-0.1, 0.6, n.y); al = mix(al, vec3(0.42, 0.13, 0.30), g * 0.8);
      g = smoothstep(0.55, 0.75, vn(p * 3.1 + 13.0)) * smoothstep(-0.3, 0.5, n.y); al = mix(al, vec3(0.13, 0.36, 0.26), g * 0.85);
      float dots = smoothstep(0.80, 0.9, vn(p * 21.0)) * smoothstep(0.5, 0.6, vn(p * 1.9 + 21.0)); al = mix(al, vec3(0.95, 0.55, 0.20), dots); glow = dots * 0.25; }
    else if (id < 2.5) { al = mix(vec3(0.85, 0.22, 0.24), vec3(1.0, 0.55, 0.36), n2); tr = 0.2; }
    else if (id < 3.5) { float k = clamp((p.y - 0.4) / 1.4, 0.0, 1.0); al = mix(vec3(0.62, 0.10, 0.30), vec3(1.0, 0.42, 0.62), k); tr = 0.35; glow = 0.10 + 0.35 * smoothstep(0.55, 1.0, k); em = al * glow * 0.35; }
    else if (id < 4.5) { al = mix(vec3(0.20, 0.42, 0.55), vec3(0.45, 0.75, 0.72), n2) * (n.y > 0.2 ? 1.0 : 0.55); tr = 0.15; }
    else if (id < 5.5) { float k = clamp(p.y / 1.4, 0.0, 1.0); al = mix(vec3(0.75, 0.25, 0.05), vec3(1.0, 0.62, 0.12), k) * (0.8 + 0.4 * n2); tr = 0.4; glow = 0.12 * k; em = al * 0.06; }
    else if (id < 6.5) { al = mix(vec3(0.75, 0.10, 0.45), vec3(1.25, 0.30, 0.75), clamp((p.y - 0.5) / 1.6, 0.0, 1.0)); tr = 0.6; sway = clamp((p.y - 0.5) / 1.8, 0.0, 1.0) * 0.7; glow = 0.16; em = al * 0.07; }
    else if (id < 7.5) { float k = smoothstep(0.35, 0.75, p.y); al = mix(vec3(0.10, 0.50, 0.45), vec3(0.65, 1.0, 0.80), k); tr = 0.7; sway = smoothstep(0.12, 0.6, p.y) * 0.8; glow = 0.55 * k; em = vec3(0.25, 0.95, 0.75) * k * 0.30; }
    else if (id < 8.5) { al = mix(vec3(0.16, 0.24, 0.05), vec3(0.34, 0.42, 0.10), n2); tr = 0.8; sway = clamp(p.y / 4.0, 0.0, 1.0); }
    else if (id < 9.5) { al = mix(vec3(0.12, 0.19, 0.30), vec3(0.22, 0.30, 0.40), n1) ; float rust = smoothstep(0.5, 0.7, fbm(p * 2.1 + 9.0)); al = mix(al, vec3(0.34, 0.20, 0.12), rust * 0.6); al = mix(al, vec3(0.10, 0.28, 0.22), smoothstep(0.5, 0.75, vn(p * 1.7)) * smoothstep(0.2, 0.9, n.y) * 0.8); spec = 0.5; }
    else if (id < 10.5) { al = mix(vec3(0.22, 0.11, 0.05), vec3(0.42, 0.23, 0.11), vn(p * vec3(4.0, 30.0, 30.0))) ; }
    else if (id < 11.5) { al = vec3(1.0, 0.70, 0.18); spec = 1.2; glow = 0.5; em = vec3(1.0, 0.58, 0.12) * 0.22; }
    else if (id < 12.5) { al = mix(vec3(0.95, 0.28, 0.10), vec3(1.0, 0.62, 0.25), n2); tr = 0.2; }
    else if (id < 13.5) { al = vec3(0.50, 0.42, 0.24); spec = 0.9; }
    else if (id < 15.5) { al = vec3(0.16, 0.18, 0.21); spec = 0.4; }
    else if (id < 16.5) { al = vec3(0.1, 0.3, 0.4); em = vec3(0.30, 1.0, 1.25) * 1.1; glow = 1.0; }
    else if (id < 17.5) { al = mix(vec3(0.20, 0.42, 0.12), vec3(0.62, 0.80, 0.28), n2); tr = 0.2; }
    else if (id < 18.5) { float k = clamp((p.y - 0.4) / 1.2, 0.0, 1.0); al = mix(vec3(0.12, 0.25, 0.62), vec3(0.42, 0.72, 1.0), k); tr = 0.35; glow = 0.1 + 0.4 * smoothstep(0.5, 1.0, k); em = al * glow * 0.4; }
    else if (id < 19.5) { al = vec3(1.25, 0.42, 0.12); tr = 0.6; sway = clamp((p.y - 0.3) / 1.8, 0.0, 1.0) * 0.7; glow = 0.12; em = al * 0.05; }
    else { al = vec3(0.45, 0.25, 0.75); }
    float ao = occ(p, n);
    vec3 L = normalize(vec3(-0.28, 1.0, -0.42)), L2 = normalize(vec3(0.95, 0.42, -0.35));
    float sh = shadow(p + n * 0.01, L), nl = max(dot(n, L), 0.0) * sh, nb = max(-dot(n, L), 0.0);
    float nl2 = max(dot(n, L2), 0.0), fr = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    vec3 col = al * (vec3(0.62, 1.18, 1.25) * 1.5 * (nl + tr * 0.45 * nb + tr * 0.2)
             + vec3(1.0, 0.42, 0.22) * 0.50 * nl2 * (0.3 + 0.7 * ao)
             + mix(vec3(0.05, 0.09, 0.17), vec3(0.20, 0.38, 0.48), n.y * 0.5 + 0.5) * ao * 0.95);
    col += (vec3(0.25, 0.75, 0.95) * 0.35 * ao * (0.4 + 0.6 * max(n.y, 0.0))) * fr * (0.4 + al);
    vec3 hv = normalize(L + v); col += spec * pow(max(dot(n, hv), 0.0), 40.0) * sh * vec3(0.8, 1.0, 1.0);
    vec3 hw = normalize(L2 + v); col += spec * 0.5 * pow(max(dot(n, hw), 0.0), 24.0) * vec3(1.0, 0.6, 0.35);
    col += em;
    float dep = max(t - 13.2, 0.0);
    vec3 f = exp(-dep * vec3(0.170, 0.100, 0.080));
    c = mix(W, col * 0.95, f);
    mk = vec3(sway, nl * f.g * (0.35 + 0.65 * max(n.y, 0.0)), clamp(glow, 0.0, 1.0) * f.g);
  }
  c = c / (1.0 + max(c - 0.75, 0.0) * 0.7);
  o = vec4(pow(max(c, 0.0), vec3(1.0)), 1.0); om = vec4(mk, 1.0);
}`;

(async () => {
  const b = await chromium.launch(), page = await b.newPage();
  page.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 1200)));
  await page.setContent('<canvas id=c></canvas>');
  await page.evaluate(([w, h, src]) => {
    const gl = window.gl = document.createElement('canvas').getContext('webgl2');
    gl.getExtension('EXT_color_buffer_float');
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec2 a;void main(){gl_Position=vec4(a,0.,1.);}')); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, src)); gl.linkProgram(p); gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
    for (let i = 0; i < 2; i++) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, w, h); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0); }
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.viewport(0, 0, w, h); gl.uniform2f(gl.getUniformLocation(p, 'u_res'), w, h); gl.enable(gl.SCISSOR_TEST);
    window.jit = gl.getUniformLocation(p, 'u_jit'); window.sum = [new Float32Array(w * h * 4), new Float32Array(w * h * 4)];
  }, [w, h, FS]);
  const T = 120, t0 = Date.now();
  for (let s = 0; s < aa * aa; s++) {
    const jx = ((s % aa) + 0.5) / aa - 0.5, jy = (Math.floor(s / aa) + 0.5) / aa - 0.5;
    for (let y = 0; y < h; y += T) for (let x = 0; x < w; x += T * 3) await page.evaluate(([x, y, a, b, jx, jy, w]) => {
      gl.uniform2f(jit, jx, jy); gl.scissor(x, y, a, b); gl.drawArrays(gl.TRIANGLES, 0, 3);
      const q = new Float32Array(a * b * 4);
      for (let i = 0; i < 2; i++) { gl.readBuffer(gl.COLOR_ATTACHMENT0 + i); gl.readPixels(x, y, a, b, gl.RGBA, gl.FLOAT, q); const S = sum[i]; for (let r = 0; r < b; r++) for (let c = 0; c < a * 4; c++) S[((y + r) * w + x) * 4 + c] += q[r * a * 4 + c]; }
    }, [x, y, Math.min(T * 3, w - x), Math.min(T, h - y), jx, jy, w]);
  }
  fs.mkdirSync(dir, { recursive: true });
  for (const [i, name, q] of [[0, 'reef.webp', 0.86], [1, 'reef-mask.webp', 0.8]]) {
    const url = await page.evaluate(([i, w, h, n, q]) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), d = x.createImageData(w, h), S = sum[i];
      for (let y = 0; y < h; y++) for (let k = 0; k < w * 4; k++) d.data[(h - 1 - y) * w * 4 + k] = k % 4 === 3 ? 255 : S[y * w * 4 + k] / n * 255 + 0.5;
      x.putImageData(d, 0, 0); return c.toDataURL('image/webp', q);
    }, [i, w, h, aa * aa, q]);
    fs.writeFileSync(path.join(dir, name), Buffer.from(url.split(',')[1], 'base64'));
  }
  console.log(`${w}×${h}, ${((Date.now() - t0) / 1000).toFixed(0)} с, риф ${(fs.statSync(path.join(dir, 'reef.webp')).size / 1024).toFixed(0)} КБ, маска ${(fs.statSync(path.join(dir, 'reef-mask.webp')).size / 1024).toFixed(0)} КБ`);
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
