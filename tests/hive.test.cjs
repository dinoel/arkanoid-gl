'use strict';
// Колыбельная «Инкубатора» (trance/hive.js): ноты, части, инструменты — без браузера. Как её ведёт игра — tests/browser-trance.cjs body
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const HIVE = require('../trance/hive.js'), { SYN } = require('../trance/synth.js');
const T = HIVE.compose(), { plan, jobs } = HIVE.plan(T), SR = 32000, O = HIVE.organs(SR, SYN(SR)), sec = n => T.secs.find(s => s.type === n);

test('части идут подряд, и маршруты дирижёра попадают ровно в их границы', () => {
  let at = 0; for (const s of T.secs) { assert.equal(s.at, at, s.type); at += s.n; } assert.equal(T.bars, at); assert.equal(plan.total, at * 16); assert.equal(plan.chords.length, at);
  const src = fs.readFileSync(path.join(__dirname, '../trance/trance.js'), 'utf8'), parts = eval('({' + /const PARTS = \{([^}]*)\}/.exec(src)[1] + '})');
  assert.deepEqual(Object.entries(parts), HIVE.SECS, 'дирижёр знает те же части той же длины');
  const body = src.slice(src.indexOf('const BODY = {'), src.indexOf('const WAY')), names = [...body.matchAll(/P\('(\w+)'(?:, (\d+))?(?:, (\d+))?\)/g)]; assert.ok(names.length > 12);
  for (const [, k, a = 0, b = parts[k]] of names) assert.ok(parts[k] && +a < +b && +b <= parts[k], k + ' ' + a + '…' + b); for (const s of HIVE.SECS) if (s[0] !== 'hold' && s[0] !== 'fight') assert.ok(names.some(n => n[1] === s[0]), s[0] + ' нигде не звучит');
});

test('колыбельная: каждый напев полон, сильные доли ложатся на аккорд или разрешаются в него, и её поют в сердце трижды', () => {
  assert.equal(HIVE.THEME.length, 8); const H = sec('heart');
  HIVE.THEME.forEach((bar, i) => {
    let s = 0; for (const [at, d, m, w] of bar) { assert.equal(at, s, 'без дыр, такт ' + i); s += d; assert.ok(m >= 60 && m <= 79 && 'aoeum'.includes(w)); } assert.ok(s === 16 || i === 1);
    const pcs = plan.chords[H.at + i].pcs; for (const at of [0, 8]) { const k = bar.findIndex(x => x[0] === at), n = bar[k]; if (n) assert.ok(pcs.includes(n[2] % 12) || bar.slice(k + 1, k + 3).some(x => pcs.includes(x[2] % 12) && Math.abs(x[2] - n[2]) < 4), `такт ${i}, доля ${at}: ${n[2]} не из ${plan.chords[H.at + i].name} и никуда не разрешается`); }
  });
  for (let b = H.at; b < H.at + H.n; b++) assert.ok(T.lane.lead[b].filter(n => !n.h).length >= 3, 'такт ' + b);
  assert.ok(T.lane.lead[H.at].every(n => !n.h) && T.lane.lead[H.at + 8].some(n => n.h), 'сначала одна, потом с голосом снизу');
});

test('сердце: «тук-тук» раз в 1,05 с, в панике чаще, сорвано — почти целый такт пустоты, а в смерти реже и реже, пока не встанет', () => {
  const lubs = n => { const s = sec(n), o = []; for (let i = s.at * 16; i < (s.at + s.n) * 16; i++) if (T.hit[i].some(h => h[0] === 'lub')) o.push((i - s.at * 16) * T.step); return o; }, gap = a => a.slice(1).map((x, i) => x - a[i]);
  for (const n of ['womb', 'skin', 'gut', 'brood', 'lungs', 'heart']) assert.ok(gap(lubs(n)).every(g => Math.abs(g - 1.0526) < 0.01), n);
  for (const n of ['nerve', 'fight', 'rage', 'panic']) assert.ok(gap(lubs(n)).every(g => Math.abs(g - 0.526) < 0.01), n);
  assert.equal(lubs('gasp').length, 0); const d = gap(lubs('death')); assert.ok(d.at(-1) > 1.9 && d.at(-1) > d[0] * 1.5, d.map(x => x.toFixed(2)).join()); const D = sec('death'); assert.ok(T.hit.slice((D.at + D.n - 1) * 16).every(h => !h.length), 'последний такт молчит');
});

test('кладка: мать поёт два такта, яйца повторяют их октавой выше и тише; в лёгких нет ни шлепков, ни костей', () => {
  const B = sec('brood'), L = sec('lungs'); for (let i = 0; i < B.n; i += 4) for (const k of [0, 1]) {
    const call = T.lane.lead[B.at + i + k].filter(n => !n.h), echo = T.lane.lead[B.at + i + k + 2].filter(n => !n.h); assert.deepEqual(echo.map(n => [n.s, n.m - 12]), call.map(n => [n.s, n.m])); assert.ok(echo.every(n => n.kid && n.v < call[0].v * 0.7)); assert.equal(T.harm[B.at + i + k], T.harm[B.at + i + k + 2]); }
  for (let b = L.at; b < L.at + L.n; b++) for (const l of ['clap', 'perc', 'hat', 'acid']) assert.ok(!T.lane[l][b].length, l);
});

test('инструменты: конечны, не щёлкают на стыках, не клипуют; одинаковые такты считаются один раз', () => {
  assert.ok(jobs.length < 640, jobs.length + ' кусков'); const seen = {};
  for (const j of jobs) { if ((seen[j.k] = (seen[j.k] || 0) + 1) > 3) continue; for (const c of O.run(j.k, j.a)) { let pk = 0; for (const v of c) { if (!Number.isFinite(v)) assert.fail(j.k + ': не число'); pk = Math.max(pk, Math.abs(v)); } assert.ok(pk > 0.01 && pk < 2, j.k + ' пик ' + pk); assert.ok(Math.abs(c[0]) < 0.03 * pk + 1e-6 && Math.abs(c.at(-1)) < 0.03 * pk + 1e-6, j.k + ' края'); } }
  for (const k of ['gut', 'acid', 'squish', 'slap', 'bones', 'chitter', 'drip', 'nerve', 'voice', 'shout', 'lung', 'choir', 'shiver', 'gulp', 'gasp', 'scream', 'exhale', 'roll']) assert.ok(seen[k], k); for (const k of ['lub', 'dub']) assert.ok(Math.max(...O.run(k)[0]) > 0.5);
});

test('голос поёт свои ноты чисто', () => {
  const j = jobs[plan.clips[sec('heart').at * 16].find(c => c.l === 'lead').id], y = O.run(j.k, j.a)[0];
  for (const n of j.a.notes) { const a = Math.round((n.s + n.d * 0.45) * T.step * SR), N = 1600; let best = 0; const c = []; for (let L = 32; L < 178; L++) { let s = 0, e = 0, q = 0; for (let i = 0; i < N; i++) { s += y[a + i] * y[a + i + L]; e += y[a + i] ** 2; q += y[a + i + L] ** 2; } c[L] = s / Math.sqrt(e * q); best = Math.max(best, c[L]); } let L = 33; while (!(c[L] > 0.92 * best && c[L] >= c[L - 1] && c[L] >= c[L + 1])) L++; const m = 69 + 12 * Math.log2(SR / L / 440); assert.ok(Math.abs(m - n.m) < 0.35, `${n.m}: ${m.toFixed(2)}`); }
});

test('свет играет всё, что слышно, а звон кирпичей попадает в аккорд такта', () => {
  const names = new Set(plan.notes.flat().map(n => n[1])); for (const n of ['kick', 'snare', 'hat', 'perc', 'bass', 'pluck', 'lead', 'stab', 'pad', 'chord', 'crash']) assert.ok(names.has(n), n);
  for (const c of plan.chords) assert.ok(c.pcs.every(p => c.sc.includes(p)) && c.pcs.includes(c.root), c.name);
});
