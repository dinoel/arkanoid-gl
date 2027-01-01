'use strict';
// Фоновый поток транса (trance.js): сочиняет трек по коду (compose.js, theme.js) и считает партии по тактам (synth.js).
// Треков в памяти до трёх: пока идёт бой с боссом, трек следующего моря уже сочинён.
// Всё, что в партии не меняется на ходу — громкость, место в стерео, срез низа, — впечатано сразу: звуковому потоку
// телефона остаётся проиграть готовый кусок. Потоков два, оба сочиняют один и тот же трек, поэтому кусок — просто номер.
importScripts('../trance/compose.js?v=d4b162de', '../trance/theme.js?v=6808c0e8', '../trance/synth.js?v=a4c18f09');

// Сведение — как в генераторе, но верх мягче: игра звенит сама, а на телефоне высокие режут ухо
const LEVEL = { kick: 0.82, clap: 0.55, hat: 0.95, ohat: 0.5, ride: 0.2, perc: 0.4, snare: 0.6, fx: 0.55, bass: 0.8, acid: 0.62, arp: 0.46, pluck: 0.46, piano: 0.74, lead: 0.84, gate: 0.7, pad: 0.56, str: 0.62, choir: 0.74 };
const LOWCUT = { clap: 300, hat: 3000, ohat: 2500, ride: 1800, snare: 150, perc: 120, arp: 240, pluck: 230, piano: 95, lead: 190, gate: 300, pad: 130, str: 190, choir: 210, acid: 120 };
const SOFT = { kick: -6, lead: -3, arp: -3, gate: -4, pluck: -4, snare: -8, clap: -7, hat: -2, ohat: -3, ride: -4, perc: -4, fx: -6, str: -3, piano: -2 }; // дБ выше 3 кГц
const PLACE = { hat: 0.10, ohat: -0.12, ride: 0.16, perc: -0.22, acid: -0.26, lead: 0.06, pluck: 0.22, piano: 0.04, arp: 0.24, gate: -0.16, str: -0.10, choir: 0.06 };

let S = null, T = null, sr = 0, jobs = [], organs = null; // organs — инструменты «Инкубатора» (hive.js): у него своя пьеса, своё сведение
const book = new Map(); // номер трека → таблица его кусков

// ---------- Обработка готового куска ----------
function biquad(x, type, f, q, dB) {
  const w = 2 * Math.PI * Math.min(f, sr * 0.45) / sr, cs = Math.cos(w), al = Math.sin(w) / (2 * q), A = Math.pow(10, dB / 40), rt = 2 * Math.sqrt(A) * al;
  let b0, b1, b2, a0, a1, a2;
  if (type === 'hp') { b0 = b2 = (1 + cs) / 2; b1 = -(1 + cs); a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; } else { // hs — полка сверху
    b0 = A * (A + 1 + (A - 1) * cs + rt); b1 = -2 * A * (A - 1 + (A + 1) * cs); b2 = A * (A + 1 + (A - 1) * cs - rt);
    a0 = A + 1 - (A - 1) * cs + rt; a1 = 2 * (A - 1 - (A + 1) * cs); a2 = A + 1 - (A - 1) * cs - rt;
  }
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
  let z1 = 0, z2 = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + z1; z1 = b1 * v - a1 * y + z2; z2 = b2 * v - a2 * y; x[i] = y; }
}
const SEA = { LEVEL, LOWCUT, SOFT, PLACE };
function season(l, ch, { LEVEL, LOWCUT, SOFT, PLACE } = SEA) {
  const g = LEVEL[l] ?? 1, p = PLACE[l] || 0;
  for (const x of ch) {
    if (LOWCUT[l]) biquad(x, 'hp', LOWCUT[l], 0.7, 0);
    if (SOFT[l]) biquad(x, 'hs', 3000, 0.7, SOFT[l]);
    for (let i = 0; i < x.length; i++) x[i] *= g;
  }
  if (!p) return ch;
  // то же, что StereoPanner: дальняя сторона уходит в ближнюю
  const L = ch[0], R = ch[1] || L.slice(), out = [new Float32Array(L.length), new Float32Array(L.length)], a = (p < 0 ? p + 1 : p) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
  for (let i = 0; i < L.length; i++) { if (p < 0) { out[0][i] = L[i] + R[i] * c; out[1][i] = R[i] * s; } else { out[0][i] = L[i] * c; out[1][i] = R[i] + L[i] * s; } }
  return out;
}

// ---------- Партии по тактам ----------
// Из событий трека — куски: у каждого слоя такт — один кусок, у долгих аккордов — сколько звучит аккорд (sound.js генератора)
function clipsOf() {
  const at = Array.from({ length: T.total }, () => []), st = T.step, q3 = x => Math.round(x * 1000) / 1000, q2 = x => Math.round(x * 50) / 50, stq = q3(st * 1000) / 1000, ids = new Map();
  const put = (s, l, k, a, len, v = 1) => {
    const key = l + k + JSON.stringify(a);
    if (!ids.has(key)) { ids.set(key, jobs.length); jobs.push({ l, k, a }); }
    at[s].push({ id: ids.get(key), l, st: s, len, v });
  };
  let last = null;
  for (let b = 0; b < T.bars; b++) {
    const S0 = b * 16, by = {};
    for (let s = 0; s < 16; s++) for (const e of T.ev[S0 + s]) (by[e.l] ??= []).push([s, e]);
    const au = k => Array.from({ length: 17 }, (_, i) => q2(autom(T, Math.min(T.total - 1, S0 + i))[k] ?? 0.6));
    for (const l of ['bass', 'acid', 'arp', 'pluck', 'piano', 'lead', 'gate']) {
      const g = by[l];
      if (!g) continue;
      const a = { n: 16, st: stq, notes: g.map(([s, e]) => { const o = { s, d: q3(e.d), v: q3(e.v) }; if (e.ns) o.ns = e.ns; else o.m = e.m; for (const k of ['h', 'hi', 'sw', 'lh', 'ac', 'to']) if (e[k]) o[k] = e[k]; return o; }) };
      if (l === 'bass') a.au = au('bas');
      if (l === 'acid') { a.au = au('acid'); a.sq = T.seeds[4] % 3 === 0; }
      if (l === 'arp') { a.au = au('arp'); a.tn = T.tone?.[1] ?? 0.5; }
      if (l === 'lead') {
        a.tn = T.tone?.[0] ?? 0.5;
        const m = a.notes.filter(x => !x.h);
        if (last && last.b === b - 1 && m[0] && m[0].s === 0) a.from = last.m;
        const z = m.at(-1); last = z && z.s + z.d > 15 ? { b, m: z.m } : null;
      }
      put(S0, l, l, a, 16);
    }
    // ударные, кроме бочки: такт каждой партии одним куском; номер записи и микросдвиг зависят от места в такте
    const tune = 2 ** (((T.key - 7 + 18) % 12 - 6) / 12);
    const hit = (s, e) => {
      const q = (b % 4) * 16 + s, x = (o, m) => ({ s, v: q3(e.v), ...o, i: m && (q * 7 + (q >> 4) * 3) % m }), late = (((q * 37) % 11) - 3) * 0.0004;
      switch (e.l) {
        case 'clap': return [x({ k: 'clap' }, 3)];
        case 'hat': return [x({ k: 'hat', t: Math.max(0, late) }, 4)];
        case 'ohat': return [{ ...x({ k: 'ohat' }, 2), i: (q >> 2) & 1 }];
        case 'ride': return [{ ...x({ k: 'ride' }, 2), i: (q >> 1) & 1 }];
        case 'perc': return [e.k === 'psh' ? x({ k: 'psh', v: q3(e.v * 0.55), t: 0.003 + Math.max(0, late) }, 3) : { s, k: e.k, v: q3(e.v * (e.k === 'tom' ? 0.9 : 1)), r: (e.r || 1) * tune, t: 0.002 }];
        default: return Array.from({ length: e.x }, (_, i) => ({ s: s + i / e.x, k: 'snare', i: (s + i) & 1, v: q3(e.v * (i ? 0.8 : 1)), r: q3((1 + e.v * 0.06) * (1 + 0.30 * (e.up || 0))) }));
      }
    };
    for (const [l, tail] of [['clap', 0.42], ['hat', 0.1], ['ohat', 0.34], ['ride', 1.1], ['perc', 0.8], ['snare', 0.3]]) if (by[l]) put(S0, l, 'kit', { n: 16, st: stq, tail, notes: by[l].flatMap(([s, e]) => hit(s, e)) }, 16);
    for (const l of ['pad', 'str', 'choir']) for (const [s, e] of by[l] || []) put(S0 + s, l, l, { n: e.d, st: stq, notes: [{ ns: e.ns, d: e.d, v: q3(e.v) }] }, e.d);
    for (const [s, e] of by.fx || []) if (/rise|lift|down|revv/.test(e.k)) {
      const c = T.chords[(b + (e.k === 'revv' ? 1 : 0)) % 8];
      put(S0 + s, 'fx', e.k, [e.k === 'revv' ? c.v.map(m => m + 12) : T.chords[0].b + 24, q3(e.d * st)], e.d, e.v);
    }
  }
  return at;
}

// Что из трека нужно дирижёру: куски, короткие удары, ход фильтров и ноты для цветомузыки
function plan() {
  const clips = clipsOf(), above = (pc, lo) => { let m = lo; while (((m % 12) + 12) % 12 !== pc) m++; return m; };
  const auto = {}, sec = 0.05;
  for (const k of ['lead', 'pad', 'arp', 'hp', 'wet', 'lvl']) auto[k] = new Float32Array(T.total);
  const hits = [], notes = [];
  for (let s = 0; s < T.total; s++) {
    const a = autom(T, s), h = [], n = [], c = T.chords[(s >> 4) % 8];
    auto.lead[s] = a.lead; auto.pad[s] = a.pad; auto.arp[s] = a.arp; auto.hp[s] = a.hp; auto.wet[s] = a.wet || 0; auto.lvl[s] = a.lvl ?? 1;
    if (s % 16 === 0 && (s === 0 || c.g !== T.chords[((s >> 4) + 7) % 8].g || s % 128 === 0)) n.push(['', 'chord', 1, above(c.root, 55), 16 * T.step]);
    for (const e of T.ev[s]) {
      const d = Math.max(sec, e.d * T.step), v = Math.min(1, e.v);
      switch (e.l) {
        case 'kick': h.push(['kick', e.v]); n.push(['kick', 'kick', 0.8 * v]); break;
        case 'fx': if (/^(crash|boom|rev)$/.test(e.k)) h.push([e.k, e.v]); if (e.k === 'crash') n.push(['fx', 'crash', 0.75 * v]); break;
        case 'clap': n.push(['clap', 'snare', 0.7 * v]); break;
        case 'snare': n.push(['snare', 'snare', 0.55 * v]); break;
        case 'hat': case 'ohat': case 'ride': n.push([e.l, 'hat', 0.6 * v]); break;
        case 'perc': n.push(['perc', 'perc', 0.7 * v]); break;
        case 'bass': n.push(['bass', 'bass', 0.8 * v, e.m, d]); break;
        case 'arp': case 'acid': n.push([e.l, 'pluck', 0.65 * v, e.m, d]); break;
        case 'gate': n.push(['gate', 'stab', 0.55 * v, e.ns[0], d]); break;
        case 'pad': n.push(['pad', 'pad', 0.7, e.ns[0], d]); break;
        case 'lead': if (!e.h) n.push(['lead', 'lead', v, e.m, d]); break;
        case 'pluck': case 'piano': if (!e.lh) n.push([e.l, 'lead', 0.8 * v, e.m, d]); break;
      }
    }
    hits.push(h); notes.push(n);
  }
  return {
    name: T.name, bpm: T.bpm, step: T.step, total: T.total, bars: T.bars, key: T.key, clips, hits, notes, auto,
    secs: T.secs.map(({ type, n, at }) => ({ type, n, at })),
    chords: T.chords.map(({ name, root, pcs, sc }) => ({ name, root, pcs, sc })),
  };
}

self.onmessage = e => {
  const d = e.data;
  if (d.code) {
    if (!S) S = SYN(sr = d.sr);
    let p;
    if (d.code === 'HIVE') {
      if (typeof HIVE === 'undefined') try { importScripts('../trance/hive.js?v=b74169d4'); } catch (e) { postMessage({ track: d.track, lost: true }); return; } // ноты живого корабля едут, только когда он прилетел
      organs ||= HIVE.organs(sr, S); ({ plan: p, jobs } = HIVE.plan(HIVE.compose())); jobs.body = true;
    } else { T = compose(d.code); jobs = []; p = plan(); } // собирает и таблицу кусков
    book.set(d.track, jobs);
    if (book.size > 3) book.delete(book.keys().next().value);
    postMessage({ track: d.track, plan: d.first ? p : null });
    return;
  }
  // эхо зала — в частоте самого звука: другую Convolver не примет
  if (d.k === 'ir') { const r = SYN(d.sr).run('ir', []); postMessage({ id: d.id, r }, r.map(c => c.buffer)); return; }
  const j = d.k ? { l: /^(kick|lub|dub)$/.test(d.k) ? 'kick' : 'fx', k: d.k, a: d.a } : book.get(d.track)?.[d.n], body = d.k ? /^.ub$/.test(d.k) : book.get(d.track)?.body;
  if (!j) { postMessage({ id: d.id, r: null }); return; } // трек уже забыт: бывает, лишь если игрок скачет по ссылкам и меню
  const r = body ? season(j.l, organs.run(j.k, j.a), HIVE.TUNE) : season(j.l, S.run(j.k, j.a));
  postMessage({ id: d.id, r }, r.map(c => c.buffer));
};
