'use strict';
// node tools/recording.cjs файл.txt [с, по — в секундах] — разбирает запись игры с телефона (debug/recorder.js): как шли
// кадры, где и из-за чего тормозило, что в это время было на поле. С отрезком — печатает его кадры подряд.
const fs = require('node:fs');
const zlib = require('node:zlib');

function read(text) {
  const m = text.match(/=== DATA (\w+) ===\s*([A-Za-z0-9+/=]+)/);
  if (!m) throw new Error('в файле нет данных');
  let b = Buffer.from(m[2], 'base64');
  if (m[1] === 'gzip') b = zlib.gunzipSync(b);
  const n = b.readUInt32LE(0), head = JSON.parse(b.subarray(4, 4 + n).toString('utf8')), cols = {};
  let at = 4 + n;
  for (const k of head.cols) {
    const size = k === 't' ? 4 : 2, v = new Float64Array(head.frames);
    for (let j = 0; j < size; j++) for (let i = 0; i < head.frames; i++) v[i] += b[at++] * 2 ** (8 * j);
    if (k === 't') for (let i = 1; i < v.length; i++) v[i] += v[i - 1];
    if (head.times.includes(k)) for (let i = 0; i < v.length; i++) v[i] /= head.unit;
    cols[k] = v;
  }
  if (at !== b.length) throw new Error(`файл не сошёлся: ${at} из ${b.length}`);
  return { text: text.slice(0, m.index).trim(), head, cols };
}
// Насколько было интересно (docs/interest.md): те же числа, что у роботов в tools/fun.cjs, но по живому игроку. Снимок поля —
// раз в полсекунды; событие — выросли очки или стало меньше кирпичей. Считается только «Классика», пока мяч в игре
const QUIET = 4;
function interest(head) {
  const out = [];
  let o = null, was = null, last = 0;
  const gap = () => { if (o && last > 1.5) { o.gaps.push(last); o.quiet += Math.max(0, last - QUIET); } last = 0; };
  const list = [...head.events.filter(e => e[1] === 'level').map(e => ({ t: e[0], lv: e[2] })), ...head.shots.map(s => ({ t: s[0], s }))].sort((a, b) => a.t - b.t);
  for (const { t, lv, s } of list) {
    if (lv) { gap(); o = lv.mode === 'classic' ? { level: lv.level, boss: lv.boss, skill: lv.skill, time: 0, quiet: 0, gaps: [], lost: 0, bricks: 0, done: false } : null; if (o) out.push(o); was = null; continue; }
    if (!o) continue;
    if (s[1] === 'clear') o.done = true;
    if (was && s[4] < was[4]) o.lost++;
    if (was && s[1] === 'play' && was[1] === 'play') {
      const dt = Math.min(1, (t - was[0]) / 1000);
      o.time += dt; last += dt;
      if (s[7] < was[7]) o.bricks += was[7] - s[7];
      if (s[3] > was[3] || s[7] < was[7]) gap();
    }
    was = s;
  }
  gap();
  return out.filter(v => v.time > 3).map(v => ({ ...v, quiet: v.quiet / v.time, gap: Math.max(0, ...v.gaps), rate: v.bricks / v.time * 60 }));
}
module.exports = { read, interest };

if (require.main === module) {
  const { text, head, cols } = read(fs.readFileSync(process.argv[2], 'utf8')), n = head.frames, T = head.times;
  const pct = (a, q) => (a.length ? a[Math.min(a.length - 1, Math.floor(a.length * q))] : 0), sorted = a => Array.from(a).sort((x, y) => x - y);
  const cell = v => (typeof v === 'number' ? v.toFixed(v < 10 ? 1 : 0) : String(v)).padStart(8), row = (name, vs) => console.log(String(name).padEnd(26) + vs.map(cell).join(''));
  const [from, to] = process.argv.slice(3).map(x => x * 1000);
  if (from !== undefined) {
    row('время', T);
    for (let i = 0; i < n; i++) if (cols.t[i] >= from && cols.t[i] <= to) row((cols.t[i] / 1000).toFixed(3) + ` м${cols.balls[i]} ч${cols.particles[i]}`, T.map(k => cols[k][i]));
    for (const e of head.events) if (e[0] >= from && e[0] <= to) console.log(e[0] / 1000, e[1], JSON.stringify(e[2]) ?? '');
    for (const s of head.shots) if (s[0] >= from && s[0] <= to) console.log('снимок', JSON.stringify(s));
    process.exit();
  }
  console.log(text + '\n\n' + JSON.stringify(head.device) + '\n' + JSON.stringify(head.settings) + '\n');
  row('мс на кадр', ['средн', '50%', '95%', '99%', 'макс']);
  for (const k of T) { const a = sorted(cols[k]); row(k, [a.reduce((x, y) => x + y, 0) / n, pct(a, 0.5), pct(a, 0.95), pct(a, 0.99), a[n - 1]]); }
  // по минутам: видно, если телефон греется и сбавляет ход
  console.log(); row('минута', ['кадр/с', 'рывков', 'расчёт', 'рисов', 'видео', 'частиц', 'голосов', 'память']);
  for (let a = 0; a < n;) {
    const min = Math.floor(cols.t[a] / 60000);
    let b = a; while (b < n && Math.floor(cols.t[b] / 60000) === min) b++;
    const avg = k => cols[k].subarray(a, b).reduce((x, y) => x + y, 0) / (b - a), raws = cols.raw.subarray(a, b), sum = raws.reduce((x, y) => x + y, 0), sh = head.shots.filter(s => Math.floor(s[0] / 60000) === min);
    row(min, [(raws.filter(v => v).length / sum) * 1000, raws.filter(v => v > 40).length, avg('update'), avg('draw'), avg('gpu'), avg('particles'), sh.reduce((x, s) => x + s[13], 0) / (sh.length || 1), sh.reduce((x, s) => Math.max(x, s[15]), 0)]);
    a = b;
  }
  // по уровням
  const levels = head.events.filter(e => e[1] === 'level');
  console.log(); row('уровень', ['кадр/с', 'рывков', 'расчёт', 'рисов', 'видео']);
  levels.forEach((e, i) => {
    const end = levels[i + 1] ? levels[i + 1][0] : Infinity, ix = [...cols.t.keys()].filter(k => cols.t[k] >= e[0] && cols.t[k] < end);
    if (!ix.length) return;
    const avg = k => ix.reduce((x, j) => x + cols[k][j], 0) / ix.length;
    row(`${e[2].mode} ${e[2].level} ${e[2].boss || e[2].gears || ''}`, [(ix.filter(j => cols.raw[j]).length / ix.reduce((x, j) => x + cols.raw[j], 0)) * 1000, ix.filter(j => cols.raw[j] > 40).length, avg('update'), avg('draw'), avg('gpu')]);
  });
  const fun = interest(head);
  if (fun.length) {
    console.log('\nНасколько интересно (каким должно быть — docs/interest.md)');
    row('уровень', ['время,с', 'пауз,%', 'долгая,с', 'потери', 'в мин', 'пройден', 'оценка']);
    for (const v of fun) row(`${v.level} ${v.boss || ''}`, [v.time, v.quiet * 100, v.gap, String(v.lost), v.rate, v.done ? 'да' : 'нет', v.skill === undefined ? '—' : v.skill.toFixed(2)]);
  }
  console.log('\nСобытия вокруг рывков (±300 мс):');
  const bad = [...cols.raw.keys()].filter(i => cols.raw[i] > 40).sort((a, b) => cols.raw[b] - cols.raw[a]).slice(0, 15).sort((a, b) => a - b);
  for (const i of bad) {
    console.log(`${(cols.t[i] / 1000).toFixed(2)} с: ${cols.raw[i].toFixed(0)} мс; прошлый кадр: ` + T.slice(1).filter(k => i && cols[k][k === 'tick' || k === 'late' ? i : i - 1] > 1.5).map(k => `${k} ${cols[k][k === 'tick' || k === 'late' ? i : i - 1].toFixed(1)}`).join(', '));
    for (const e of head.events) if (Math.abs(e[0] - cols.t[i]) < 300) console.log('      ' + (e[0] / 1000).toFixed(2), e[1], JSON.stringify(e[2]) ?? '');
  }
}
