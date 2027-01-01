'use strict';
// Музыка «Инкубатора» — колыбельная, которую живой корабль поёт своим яйцам. Сочинена для игры целиком: ноты, аранжировка и
// инструменты здесь, играет её тот же дирижёр, что и моря (trance.js), считает тот же фоновый поток (worker.js).
//   Сердце вместо бочки: 114 ударов в минуту, «тук-тук» раз в две доли — 1,05 с, как пульс жил на экране.
//   Вместо тарелок хлюпает, вместо хлопка шлепок по мясу, вместо перкуссии стучат кости, бас урчит гласными, как живот.
//   Гармония — фа минор, который соскальзывает в до-диез минор и ля минор: соседние минорные трезвучия через большую терцию, «не отсюда».
// Части идут за кораблём: кожа → кишки → сердце (тема целиком) → сердце сорвано: вдох и пустота → нервы → глаз открывается → бой → смерть.
const HIVE = (() => {
  const BPM = 114, STEP = 15 / BPM, KEY = 5;
  const SECS = [['womb', 8], ['skin', 16], ['gut', 24], ['brood', 16], ['lungs', 16], ['heart', 24], ['gasp', 2], ['nerve', 24], ['hold', 8], ['fight', 16], ['rage', 16], ['panic', 16], ['death', 8]];
  // аккорд: тоника, звуки, лад для колокольчиков кирпичей, голоса пэда и хора, бас
  const CH = {
    Fm: [5, [5, 8, 0], [5, 7, 8, 10, 0, 1, 3], [53, 60, 65, 68], 29], Gb: [6, [6, 10, 1], [6, 8, 10, 0, 1, 3, 5], [54, 61, 66, 70], 30], 'C#m': [1, [1, 4, 8], [1, 3, 4, 6, 8, 9, 11], [52, 61, 64, 68], 37],
    Am: [9, [9, 0, 4], [9, 11, 0, 2, 4, 5, 7], [52, 60, 64, 69], 33], C7: [0, [0, 4, 7, 10], [0, 1, 4, 5, 7, 8, 10], [52, 58, 64, 67], 36], Bdim: [11, [11, 2, 5, 8], [11, 0, 2, 3, 5, 6, 8], [53, 59, 62, 68], 35],
  };
  const LULL = [0, 1, 0, 1, 2, 3, 2, 3, 4, 5, 4, 5, 6, 7, 6, 7]; // кладка: мать поёт два такта колыбельной — яйца повторяют
  const STILL = ['Fm', 'Fm', 'Fm', 'Gb', 'Fm', 'Fm', 'C#m', 'Gb'], SONG = ['Fm', 'Fm', 'C#m', 'C#m', 'Fm', 'Gb', 'Am', 'C7'], DREAD = ['Fm', 'Fm', 'C#m', 'Bdim', 'Fm', 'Gb', 'Bdim', 'C7'];
  // Колыбельная: [шаг, длина, нота, гласная]. «Баю-баю» качается 6 + 2 + 4 + 4; в третьем такте тот же напев, но фа стало ми
  const THEME = [
    [[0, 6, 72, 'a'], [6, 2, 68, 'u'], [8, 4, 72, 'a'], [12, 4, 68, 'u']], [[0, 6, 70, 'o'], [6, 2, 68, 'u'], [8, 2, 67, 'u'], [10, 6, 65, 'm']],
    [[0, 6, 68, 'a'], [6, 2, 64, 'u'], [8, 4, 68, 'a'], [12, 4, 64, 'u']], [[0, 6, 71, 'o'], [6, 2, 68, 'u'], [8, 8, 64, 'm']],
    [[0, 6, 72, 'a'], [6, 2, 68, 'u'], [8, 4, 72, 'a'], [12, 4, 77, 'a']], [[0, 6, 73, 'a'], [6, 2, 70, 'o'], [8, 8, 66, 'u']],
    [[0, 6, 76, 'a'], [6, 2, 72, 'o'], [8, 4, 69, 'o'], [12, 4, 72, 'a']], [[0, 4, 73, 'a'], [4, 2, 72, 'o'], [6, 2, 70, 'o'], [8, 4, 67, 'u'], [12, 4, 64, 'm']],
  ];
  // Рисунки такта. Цифра — сила, буква — какая кость, точка — пауза
  const SQUISH = { skin: ['..1...2...1...21', '..1...2..1....2.'], gut: ['.12.1.2..12.1.21', '.1..1.2..12.1.2.'], heart: ['..2.1.2...2.1.2.', '..2.1.2...2.1.21'], nerve: ['112.112.112.1121', '112.112.11211.21'], fight: ['..3...3...3...31', '..3..13...3.113.'], rage: ['1.3.1.3.1.3.1131', '1.3.1.311.3.1.32'] };
  const BONES = { gut: ['a..b..a.c..b.a..', 'a..b..a.c.d.b..e'], heart: ['......a.....b...', '......a...c.b...'], nerve: ['a.bca.bca.cba.dc', 'a.bca.bca.ceb.fd'], fight: ['a..a..b.a..c..b.', 'a..a..b.a.cb.dec'] };
  const ACID = [
    [[0, 1, 0], [2, 1, 0, 'a'], [3, 1, 12, 't'], [4, 1, 0], [6, 1, 1, 't'], [7, 1, 0], [9, 1, 3, 'a'], [10, 1, 0], [12, 1, 12, 'at'], [13, 1, 10], [14, 1, 0], [15, 1, 1, 't']],
    [[0, 1, 0, 'a'], [2, 1, 0], [3, 1, 12, 't'], [4, 1, 0], [6, 2, 6, 't'], [8, 1, 5], [9, 1, 3, 'a'], [11, 1, 0], [12, 1, 13, 'at'], [13, 1, 12], [15, 1, -2, 't']],
  ];
  const NERVE = [[0, 2, 4, 1, 3, 5, 2, 4, 0, 3, 5, 1, 4, 2, 6, 5], [0, 3, 5, 2, 4, 6, 3, 5, 1, 4, 6, 2, 5, 3, 7, 6]];
  const rng = seed => { let a = (seed * 2654435761) >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

  // ---------- Аранжировка ----------
  // T: bars, secs, harm — аккорд каждого такта, lane[слой][такт] — ноты, long[шаг] — долгое: [слой, инструмент, данные, шагов], hit[шаг] — удары сердца и раскаты
  function compose() {
    let at = 0; const secs = SECS.map(([type, n]) => { const s = { type, n, at }; at += n; return s; }), bars = at, lane = {}, long = Array.from({ length: bars * 16 }, () => []), hit = Array.from({ length: bars * 16 }, () => []), harm = [], r = rng(41);
    const add = (l, b, ...n) => { const a = lane[l] ||= Array.from({ length: bars }, () => []); a[b].push(...n); }, beat = (b, s, k, v) => hit[b * 16 + s].push([k, v]), hold = (b, l, k, a, n, v = 1) => long[b * 16].push([l, k, a, n, v]);
    const digits = (l, b, p, k = 1) => { for (let s = 0; s < 16; s++) if (p[s] > '0' && p[s] <= '9') add(l, b, { s, v: [0, 0.38, 0.66, 0.95][p[s]] * k }); }, bones = (b, p, k = 1) => { for (let s = 0; s < 16; s++) if (p[s] !== '.') add('perc', b, { s, i: p.charCodeAt(s) - 97, v: k * (s % 4 ? 0.62 : 0.9) }); };
    const near = (ch, m, d) => { let x = m; do x += d; while (!CH[ch][1].includes(((x % 12) + 12) % 12) || Math.abs(x - m) < 3); return x; };
    const lad = (ch, i) => { const t = []; for (let m = 65; t.length <= i; m++) if (CH[ch][1].includes(m % 12)) t.push(m); return t[i]; };
    // напев такта i темы на такте b: v — сила, o — октава, low — второй голос снизу, grit — хрип
    const sing = (b, i, v, { o = 0, low = 0, grit = 0, vow } = {}) => { for (const [s, d, m, w] of THEME[i % 8]) { add('lead', b, { s, d, m: m + o, w: vow || w, v, grit }); if (low) add('lead', b, { s, d, m: near(harm[b], m + o, -1), w: vow || w, v: v * low, grit, h: 1 }); } };
    for (const sec of secs) for (let i = 0; i < sec.n; i++) {
      const b = sec.at + i, q = i % 8, odd = i & 1, last = i === sec.n - 1, t = sec.type; let ch = (t === 'heart' || t === 'rage' || t === 'panic' ? SONG : t === 'nerve' || t === 'hold' || t === 'fight' ? DREAD : STILL)[q]; if (t === 'brood') ch = SONG[LULL[i]]; if (t === 'lungs') ch = ['Fm', 'Fm', 'C#m', 'C#m', 'Fm', 'Fm', 'Gb', 'Gb'][q]; if (t === 'womb' || t === 'gasp') ch = 'Fm'; if (t === 'death') ch = ['Fm', 'C#m', 'Fm', 'Gb', 'Fm', 'Fm', 'Fm', 'Fm'][i];
      harm.push(ch); const [, , , vox, B] = CH[ch], g = (s, d, k, v = 0.85, w = 'ou', x) => add('bass', b, { s, d, m: B + k, v, w, ...(x ? { to: 1 } : {}) });
      const lub = (s, v = 1) => beat(b, s, 'lub', v), dub = (s, v = 0.62) => beat(b, s, 'dub', v), slow = k => { lub(0, k); dub(3, 0.62 * k); lub(8, 0.92 * k); dub(11, 0.58 * k); }, fast = k => { for (const s of [0, 4, 8, 12]) { lub(s, k * (s % 8 ? 0.84 : 1)); dub(s + 2, 0.46 * k); } };
      // дыхание: такт вдох, такт выдох
      if (!odd && !(t === 'gasp')) hold(b, 'pad', 'lung', { ns: vox, v: t === 'lungs' ? 0.95 : t === 'womb' || t === 'death' ? 0.9 : t === 'heart' ? 1 : 0.8 }, 32);
      switch (t) {
        case 'womb':
          slow(0.9); if (i % 4 === 2) add('pluck', b, { s: 6, m: 84, v: 0.5 }); if (i % 4 === 3) add('pluck', b, { s: 3, m: 80, v: 0.42 }); if (i === 5) add('ohat', b, { s: 9, v: 0.5, i: 1 });
          break;
        case 'skin': { // кожа: сердце, редкое урчание, капли вспоминают колыбельную
          slow(0.95); const [x, y] = THEME[q]; add('pluck', b, { s: x[0], m: x[2] + 12, v: 0.50 }, { s: y[0], m: y[2] + 12, v: 0.34 });
          if (i > 1) { if (!odd) { g(2, 4, 0, 0.8, 'uo'); g(10, 1, 0, 0.6, 'oa'); g(11, 4, 0, 0.8, 'ao', 1); } else { g(2, 5, 0, 0.8, 'ou'); g(10, 2, 3, 0.7, 'oa', 1); g(12, 3, 1, 0.75, 'au', 1); } }
          if (i > 7) digits('hat', b, SQUISH.skin[odd], 0.9); if (i > 3 && r() < 0.5) add('ohat', b, { s: 4 + Math.floor(r() * 9), v: 0.45 + 0.3 * r(), i: Math.floor(r() * 4) });
          if (i === 10 || i === 14) add('lead', b, { s: 0, d: 15, m: i === 10 ? 72 : 68, w: 'm', v: 0.42 }); if (i === 11 || i === 15) add('lead', b, { s: 0, d: 10, m: i === 11 ? 68 : 65, w: 'm', v: 0.36 });
          if (last) hold(b, 'fx', 'gulp', { d: 16 }, 16, 0.9);
          break;
        }
        case 'gut': { // кишки: бас отвечает сердцу, кислота хлюпает, на третью долю шлепок, потом кости и нервы
          slow(1); digits('hat', b, SQUISH.gut[odd]); if (i > 1) add('clap', b, { s: 8, v: 0.9 }); if (i % 4 === 3) add('clap', b, { s: 15, v: 0.42 });
          if (!odd) { g(2, 1, 12, 0.6, 'ae'); g(3, 3, 0, 0.9, 'ou'); g(6, 1, 0, 0.7, 'oa'); g(10, 1, 10, 0.6, 'ea'); g(11, 3, 0, 0.9, 'ao'); g(14, 2, 1, 0.8, 'au', 1); } else { g(2, 1, 0, 0.7, 'oa'); g(3, 3, 0, 0.9, 'ou'); g(6, 2, 3, 0.75, 'ae', 1); g(10, 1, 0, 0.7, 'ou'); g(11, 2, 0, 0.9, 'oa'); g(14, 1, 6, 0.8, 'ae'); g(15, 1, 5, 0.8, 'eo', 1); }
          if (i > 7) { bones(b, BONES.gut[odd], i < 12 ? 0.7 : 1); for (const [s, d, k, f = ''] of ACID[odd]) add('acid', b, { s, d: f.includes('t') ? d + 0.2 : d * 0.55, m: 41 + k + (ch === 'Gb' ? 1 : ch === 'C#m' ? -4 : 0), v: f.includes('a') ? 1 : 0.72, ac: f.includes('a'), to: f.includes('t') }); }
          if (i > 15) { for (const [n, s] of [0, 3, 6, 10, 13].entries()) add('arp', b, { s, m: lad(ch, [0, 2, 4, 3, 5][n]) + 12, v: n % 2 ? 0.5 : 0.8 }); if (q === 0) add('lead', b, { s: 0, d: 16, m: 73, w: 'o', v: 0.5 }); if (q === 1) add('lead', b, { s: 0, d: 12, m: 72, w: 'u', v: 0.5 }); if (q === 4) add('lead', b, { s: 0, d: 16, m: 77, w: 'o', v: 0.5 }); if (q === 5) add('lead', b, { s: 0, d: 12, m: 76, w: 'u', v: 0.46 }); }
          if (r() < 0.45) add('ohat', b, { s: 1 + Math.floor(r() * 13), v: 0.5 + 0.3 * r(), i: Math.floor(r() * 4) });
          if (q === 0) hold(b, 'str', 'shiver', { ns: [72, 73, 77], d: 64 }, 64); if (q === 4) hold(b, 'str', 'shiver', { ns: [72, 73, 78], d: 64 }, 64); if (i % 8 === 7) hold(b, 'fx', 'gulp', { d: 16 }, 16, 0.8);
          break;
        }
        case 'brood': { // кладка: два такта поёт мать, два — яйца за ней, тонко и вразнобой; стрекочут, кто-то уже скребётся
          const k = LULL[i], kids = i % 4 > 1, late = i > 7; slow(0.95);
          if (!kids) sing(b, k, 0.62, { vow: odd ? 'm' : 'o' });
          else for (const [j, [s, d, m, w]] of THEME[k].entries()) { add('lead', b, { s, d: Math.max(1.2, d * 0.62), m: m + 12, w: w === 'm' ? 'u' : w, v: 0.34, kid: 1 }); if (late || j % 2 === 0) add('lead', b, { s: Math.min(15, s + 1), d: Math.max(1, d * 0.45), m: m + 12, w: 'u', v: 0.24, kid: 1, h: 1 }); }
          if (!odd) { g(0, 5, 0, 0.72, 'uo'); g(10, 3, 0, 0.6, 'oa', 1); } else { g(0, 4, 0, 0.7, 'ou'); g(11, 4, 7, 0.6, 'ao', 1); } digits('hat', b, SQUISH.skin[odd], kids ? 1 : 0.7);
          if (kids) for (const [s, v] of [[2, 0.45], [9, 0.6], ...(late ? [[13, 0.5]] : [])]) add('ohat', b, { s: s + Math.floor(r() * 2), v, i: Math.floor(r() * 4) }); if (late) { bones(b, BONES.heart[odd], 0.65); if (odd) add('clap', b, { s: 8, v: 0.5 }); }
          add('pluck', b, { s: 7, m: lad(ch, 1 + q % 4) + 12, v: 0.34 }, { s: 13, m: lad(ch, 3 - q % 3) + 12, v: 0.26 }); if (q === 0) hold(b, 'str', 'shiver', { ns: [72, 77], d: 64 }, 64); if (q === 7) hold(b, 'fx', 'gulp', { d: 16 }, 16, 0.8);
          break;
        }
        case 'lungs': { // лёгкие: темно и пусто. Огромное дыхание, сердце глухо и издалека, капли с эхом, шёпот, что не решается запеть
          slow(0.56); if (!odd) g(0, 15, 0, 0.5, 'uo'); else if (q % 4 === 3) g(8, 7, 1, 0.42, 'ou', 1); const [x] = THEME[q]; for (const [n, v] of [0.52, 0.30, 0.17, 0.09].entries()) add('pluck', b, { s: (odd ? 2 : 4) + 3 * n, m: x[2] + (odd ? 0 : 12), v });
          if (!odd) for (const [n, s] of [1, 3.5, 6, 8.5, 11, 13.5].entries()) add('arp', b, { s, m: lad(ch, n + (q >> 1)) + 12, v: 0.16 + 0.05 * n }); // пылинки летят на вдох
          if (i % 8 === 4) sing(b, 0, 0.36, { vow: 'm' }); if (i % 8 === 5) sing(b, 1, 0.30, { vow: 'u' }); if (i > 7 && q === 1) add('lead', b, { s: 4, d: 12, m: 77, w: 'u', v: 0.26, fall: 1 });
          if (i % 4 === 1) hold(b, 'fx', 'exhale', { d: 30 }, 30, 0.34); if (q === 2) hold(b, 'str', 'shiver', { ns: [64, 68, 73], d: 32 }, 32, 0.7); if (i === 11) add('ohat', b, { s: 6, v: 0.4, i: 2 }); if (last) hold(b, 'fx', 'gulp', { d: 16 }, 16, 0.8);
          break;
        }
        case 'heart': { // сердце: колыбельная целиком, трижды — одна, с голосом снизу, с хором
          const pass = i >> 3; slow(1.08); sing(b, q, [0.80, 0.88, 0.95][pass], { low: pass ? 0.62 : 0 });
          g(0, 5, 0, 0.8, 'uo'); g(6, 2, 7, 0.6, 'oa'); g(8, 5, 0, 0.8, 'ou'); g(14, 2, [0, 1, -1][(CH[SONG[(q + 1) % 8]][4] > B) + 2 * (CH[SONG[(q + 1) % 8]][4] < B)], 0.7, 'oa', 1);
          if (pass) { digits('hat', b, SQUISH.heart[odd], 0.9); add('clap', b, { s: 8, v: 0.75 }); bones(b, BONES.heart[odd], 0.8); } if (q === 0 || harm[b] !== harm[b - 1]) { const n = SONG[q + 1] === ch ? 2 : 1; if (pass) hold(b, 'choir', 'choir', { ns: vox.slice(pass > 1 ? 0 : 1), d: n * 16, v: pass > 1 ? 0.95 : 0.7 }, n * 16); }
          if (pass > 1) for (let s = 0; s < 16; s += 2) add('arp', b, { s, m: lad(ch, NERVE[0][s]) + 12, v: s % 6 ? 0.42 : 0.68 }); add('pluck', b, { s: 15, m: lad(ch, 2 + (q % 3)) + 12, v: 0.4 });
          if (i % 8 === 4) hold(b, 'str', 'shiver', { ns: [72, 77], d: 64 }, 64); if (q === 7) hold(b, 'fx', 'gulp', { d: 16 }, 16, 0.6);
          break;
        }
        case 'gasp': // сердце сорвали: вдох — и ничего, кроме одного запоздалого «тук»
          if (!i) { hold(b, 'fx', 'gasp', { d: 26 }, 26, 1); add('lead', b, { s: 2, d: 12, m: 77, w: 'u', v: 0.42, fall: 1 }); } else { beat(b, 10, 'dub', 0.5); add('pluck', b, { s: 4, m: 77, v: 0.5 }); }
          break;
        case 'nerve': // нервы: сердце — другое, где-то глубже, — частит, разряды бегут по нитям, мать зовёт обрывками
          fast(0.92); digits('hat', b, SQUISH.nerve[odd], 0.85); if (i > 3) { add('clap', b, { s: 4, v: 0.7 }, { s: 12, v: 0.85 }); bones(b, BONES.nerve[odd], i < 8 ? 0.7 : 0.95); }
          for (const s of [0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15]) if (s % 4 || i > 7) g(s, 0.8, s === 15 && odd ? 1 : s % 8 === 6 ? 12 : 0, s % 4 === 2 ? 0.9 : 0.7, s % 8 > 4 ? 'oa' : 'uo');
          for (let s = 0; s < 16; s++) if (i > 1 || s % 2 === 0) add('arp', b, { s, m: lad(ch, NERVE[i >> 2 & 1][s]) + 12, v: [0, 3, 6, 8, 11, 14].includes(s) ? 0.85 : 0.45 });
          if (i > 7) for (const [s, d, k, f = ''] of ACID[odd]) if (s % 2 || i > 15) add('acid', b, { s, d: f.includes('t') ? d + 0.2 : d * 0.5, m: 41 + k + (B - 29 > 6 ? B - 41 : B - 29), v: f.includes('a') ? 0.9 : 0.66, ac: f.includes('a'), to: f.includes('t') });
          if (q === 2 || q === 3) sing(b, q, 0.62, { o: 0, vow: 'o' }); if (i > 15 && (q === 6 || q === 7)) sing(b, q, 0.72, { low: 0.5 }); if (r() < 0.5) add('ohat', b, { s: Math.floor(r() * 13), v: 0.6, i: Math.floor(r() * 4) });
          if (i % 4 === 0) hold(b, 'str', 'shiver', { ns: q ? [73, 77, 80] : [72, 77, 78], d: 64 }, 64); if (i > 15 && i % 2 === 0) hold(b, 'choir', 'choir', { ns: vox.slice(1), d: 16, v: 0.5 }, 16); if (i % 8 === 7) hold(b, 'fx', 'gulp', { d: 16 }, 16, 0.7);
          break;
        case 'hold': // глаз открывается: пульс учащается, вдох за вдохом, последний — и задержал дыхание
          if (i < 3) slow(0.95); else if (i < 5) fast(0.95); else if (i < 7) for (let s = 0; s < 16; s += 2) beat(b, s, s % 4 ? 'dub' : 'lub', s % 4 ? 0.62 : 0.9); else for (let s = 0; s < 11; s++) beat(b, s, s % 2 ? 'dub' : 'lub', 0.55 + 0.04 * s);
          if (i < 7) for (let s = 0; s < 16; s += i < 4 ? 4 : 2) add('snare', b, { s, v: 0.26 + 0.06 * i, i: s }); else for (let s = 0; s < 11; s++) add('snare', b, { s, v: 0.5 + 0.045 * s, i: s });
          if (!odd) hold(b, 'fx', 'gasp', { d: i === 6 ? 28 : 30 }, 30, 0.45 + 0.09 * i); if (i % 4 === 0) hold(b, 'str', 'shiver', { ns: i ? [74, 77, 80, 83] : [72, 77, 80], d: i ? 60 : 64, full: 1 }, 64); if (i < 7) hold(b, 'choir', 'choir', { ns: vox.slice(1).map(m => m + (i > 3 ? 12 : 0)), d: i === 6 ? 24 : 16, v: 0.5 + 0.06 * i }, 16);
          if (i < 7) for (let s = 0; s < 16; s++) if (s % 2 === 0 || i > 3) add('arp', b, { s, m: lad(ch, NERVE[1][s]) + 12, v: 0.4 + 0.05 * i }); if (i > 1 && i < 7) sing(b, i === 6 ? 7 : i + 1, 0.5 + 0.06 * i, { grit: i > 4 ? 0.3 : 0 });
          break;
        default: if (t !== 'death') { // бой: бочка-сердце на каждую долю, бас катится шестнадцатыми, кислота, выкрики хора
          const wild = t === 'panic', mid = t === 'rage'; for (const s of [0, 4, 8, 12]) lub(s, 1.15); if (wild) for (const s of [2, 6, 10, 14]) dub(s, 0.55); else { dub(3, 0.4); dub(11, 0.4); } if (i % 4 === 3) for (const s of [13, 14, 15]) dub(s, 0.5 + 0.1 * (s - 12));
          digits('hat', b, (t === 'fight' ? SQUISH.fight : SQUISH.rage)[odd]); add('clap', b, { s: 4, v: 0.95 }, { s: 12, v: 1 }); if (i % 4 === 3) add('clap', b, { s: 15, v: 0.5 }); bones(b, (wild ? BONES.nerve : BONES.fight)[odd]);
          for (let s = 0; s < 16; s++) if (s % 4) g(s, 0.85, odd && s > 13 ? (s === 14 ? 1 : 6) : s === 7 || s === 11 ? 12 : 0, s % 4 === 2 ? 0.95 : 0.78, ['uo', 'oa', 'ae', 'ou'][(s + i) % 4]);
          if (i > (t === 'fight' ? 3 : -1)) for (const [s, d, k, f = ''] of ACID[(i >> 1) & 1]) add('acid', b, { s, d: f.includes('t') ? d + 0.2 : d * 0.55, m: 41 + k + (B - 29 > 6 ? B - 41 : B - 29) + (wild && s > 7 ? 12 : 0), v: f.includes('a') ? 1 : 0.75, ac: f.includes('a'), to: f.includes('t') });
          for (const s of mid ? [0, 6] : [0, 3, 6, 11]) if (!(mid && odd)) add('gate', b, { s, d: s === 6 ? 3 : 1.6, ns: vox.slice(1).map(m => m + (wild ? 12 : 0)), v: s ? 0.72 : 0.95 });
          if (mid) sing(b, q, 0.95, { low: i > 7 ? 0.6 : 0, grit: 0.25 }); if (wild) sing(b, q, 1, { o: i > 7 ? 0 : 0, low: 0.7, grit: 0.55 }); if (t === 'fight' && i > 7 && (q === 2 || q === 3 || q === 6 || q === 7)) sing(b, q, 0.8, { grit: 0.35 });
          if (mid || wild) { if (q % 2 === 0) hold(b, 'choir', 'choir', { ns: vox.slice(wild ? 0 : 1), d: harm[b] === SONG[q + 1] ? 32 : 16, v: wild ? 1 : 0.7 }, 32); else if (harm[b] !== harm[b - 1]) hold(b, 'choir', 'choir', { ns: vox.slice(wild ? 0 : 1), d: 16, v: wild ? 1 : 0.7 }, 16); }
          if (wild || i > 7) for (let s = 0; s < 16; s++) add('arp', b, { s, m: lad(ch, NERVE[odd][s]) + 12, v: [0, 3, 6, 8, 11, 14].includes(s) ? 0.75 : 0.42 });
          if (i % 4 === 0) hold(b, 'str', 'shiver', { ns: q ? [73, 77, 80] : [72, 77, 78], d: 64 }, 64); if (!i) { hold(b, 'fx', 'scream', { d: 20 }, 20, wild ? 1 : 0.85); beat(b, 0, 'boom', wild ? 0.9 : 0.75); } if (q === 7) hold(b, 'fx', 'gulp', { d: 16 }, 16, 0.6);
        } else { // смерть: сердце сбивается, реже, реже, последний напев — и выдох
          const H = [[[0, 1], [3, 0.6], [9, 0.9]], [[2, 0.85], [6, 0.5], [13, 0.8]], [[4, 0.8], [8, 0.45]], [[0, 0.72], [5, 0.4]], [[0, 0.66], [6, 0.36]], [[4, 0.55]], [[4, 0.42]], []][i]; H.forEach(([s, v], n) => beat(b, s, n === 1 ? 'dub' : 'lub', v));
          if (i < 2) sing(b, i * 2, 0.6, { vow: 'u' }); if (i === 2) sing(b, 6, 0.5, { vow: 'u' }); if (i === 3) sing(b, 7, 0.42, { vow: 'm' }); if (i === 4) add('lead', b, { s: 0, d: 16, m: 65, w: 'm', v: 0.36 }); if (i < 6) add('pluck', b, { s: 6, m: THEME[i][0][2] + 12, v: 0.4 - 0.05 * i }); if (i === 5) hold(b, 'fx', 'exhale', { d: 40 }, 40, 1);
        }
      }
      if (t === 'death' && i > 5) long[b * 16] = long[b * 16].filter(x => x[0] !== 'pad');
    }
    return { name: 'Колыбельная', bpm: BPM, step: STEP, key: KEY, bars, total: bars * 16, secs, harm, lane, long, hit };
  }
  // Ход фильтров и громкости по частям: lead, pad, arp — насколько раскрыты, acid, bas — яркость, wet — сколько зала, lvl — общая громкость
  const AUTO = {
    womb: f => ({ lead: 0.5, pad: 0.34, arp: 0.3, acid: 0.1, bas: 0.3, wet: 1, lvl: 0.92 }), skin: f => ({ lead: 0.5, pad: 0.36, arp: 0.3, acid: 0.1, bas: 0.3 + 0.2 * f, wet: 0.8, lvl: 0.94 }),
    gut: f => ({ lead: 0.56, pad: 0.4, arp: 0.5, acid: 0.10 + 0.42 * f, bas: 0.5 + 0.2 * f, wet: 0.4, lvl: 0.93 }), brood: f => ({ lead: 0.56, pad: 0.38, arp: 0.4, acid: 0.1, bas: 0.34 + 0.1 * f, wet: 0.66, lvl: 0.95 }), lungs: f => ({ lead: 0.48, pad: 0.46 + 0.06 * Math.sin(f * 50), arp: 0.34, acid: 0, bas: 0.20, wet: 1, lvl: 0.80 }),
    heart: f => ({ lead: 0.66 + 0.06 * f, pad: 0.46 + 0.12 * f, arp: 0.5, acid: 0.3, bas: 0.42, wet: 0.5, lvl: 0.96 }), gasp: () => ({ lead: 0.6, pad: 0.4, arp: 0.3, acid: 0.1, bas: 0.3, wet: 1, lvl: 1 }),
    nerve: f => ({ lead: 0.64, pad: 0.44, arp: 0.55 + 0.25 * f, acid: 0.22 + 0.4 * f, bas: 0.5 + 0.25 * f, wet: 0.35, lvl: 0.92 }), hold: f => ({ lead: 0.5 + 0.22 * f, pad: 0.4 + 0.3 * f, arp: 0.5 + 0.35 * f, acid: 0.5, bas: 0.5, wet: 0.7 - 0.3 * f, lvl: 0.84 + 0.14 * f, hp: Math.max(0, f * 1.3 - 0.5) }),
    fight: f => ({ lead: 0.7, pad: 0.5, arp: 0.7, acid: 0.36 + 0.26 * f, bas: 0.72, wet: 0.1, lvl: 1 }), rage: f => ({ lead: 0.72, pad: 0.5, arp: 0.75, acid: 0.48 + 0.2 * f, bas: 0.76, wet: 0.1, lvl: 1 }), panic: f => ({ lead: 0.74, pad: 0.55, arp: 0.85, acid: 0.62 + 0.2 * f, bas: 0.85, wet: 0, lvl: 1 }), death: f => ({ lead: 0.56 - 0.2 * f, pad: 0.4 - 0.2 * f, arp: 0.3, acid: 0, bas: 0.3, wet: 1, lvl: 0.95 }),
  };
  const auto = (T, s) => { const b = s >> 4, sec = T.secs.findLast(x => x.at <= b); return { hp: 0, ...AUTO[sec.type]((s - sec.at * 16) / (sec.n * 16)) }; };

  // ---------- Инструменты ----------
  // organs(sr, S): S — синтез генератора (synth.js), хор и кислота — его
  function organs(sr, S) {
    const TAU = 2 * Math.PI, hz = m => 440 * 2 ** ((m - 69) / 12), len = s => Math.max(1, Math.round(s * sr)), A = n => new Float32Array(n), two = n => [A(n), A(n)], mix = (a, b, t) => a + (b - a) * t, cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), ease = x => x * x * (3 - 2 * x);
    const noise = (n, r) => { const x = A(n); for (let i = 0; i < n; i++) x[i] = r() * 2 - 1; return x; };
    // фильтр переменных состояния; f — число или функция времени (пересчёт раз в 32 отсчёта)
    function svf(x, type, f, q = 0.7) {
      let a = 0, b = 0, g = 0, a1 = 0, a2 = 0, a3 = 0; const k = 1 / q, fn = typeof f === 'function', set = v => { g = Math.tan(Math.PI * cl(v, 20, sr * 0.45) / sr); a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2; }; if (!fn) set(f);
      for (let i = 0; i < x.length; i++) { if (fn && !(i & 31)) set(f(i / sr)); const v = x[i], v3 = v - b, v1 = a1 * a + a2 * v3, v2 = b + a2 * a + a3 * v3; a = 2 * v1 - a; b = 2 * v2 - b; x[i] = type === 'lp' ? v2 : type === 'bp' ? v1 * k : v - k * v1 - v2; } return x;
    }
    const saw = (p, dt) => { let y = 2 * p - 1; if (p < dt) { const x = p / dt; y -= x + x - x * x - 1; } else if (p > 1 - dt) { const x = (p - 1) / dt; y -= x * x + x + x + 1; } return y; };
    const put = (o, x, at, v, pan = 0) => { const l = v * Math.sqrt((1 - pan) / 2) * 1.414, r = v * Math.sqrt((1 + pan) / 2) * 1.414, n = Math.min(x.length, o[0].length - at); for (let i = Math.max(0, -at); i < n; i++) { o[0][at + i] += x[i] * l; o[1][at + i] += x[i] * r; } };
    const tail = o => { const q = len(0.006); for (const y of o) for (let i = 0; i < q && i < y.length; i++) y[y.length - 1 - i] *= i / q; return o; };
    // пузырёк: короткий свист, который лопается вверх
    const bubble = (f, d, up = 1.9, v = 1) => { const n = len(d), x = A(n); let p = 0; for (let i = 0; i < n; i++) { const u = i / n; p += f * up ** (u * u) / sr; x[i] = v * Math.sin(TAU * p) * Math.min(1, i / (0.0016 * sr)) * (1 - u) ** 1.6; } return x; };
    // гласные: частоты трёх резонансов рта, их сила и добротность; m — рот закрыт
    const VOW = { a: [830, 1220, 2750, 1, 0.62, 0.20], o: [520, 900, 2600, 1, 0.46, 0.10], u: [370, 830, 2500, 1, 0.26, 0.05], e: [560, 1850, 2700, 1, 0.46, 0.18], m: [265, 980, 2200, 1, 0.10, 0.02] };

    const ORG = {
      // бас-кишки: пила с квадратом через две гласные, которые на каждой ноте переползают одна в другую; урчит, внизу ровный синус
      gut(c) {
        const N = len(c.n * c.st + 0.14), src = A(N), sub = A(N), am = A(N), f1 = A((N >> 5) + 1), f2 = A((N >> 5) + 1), ns = c.notes, at = ns.map(x => len(x.s * c.st)), off = ns.map(x => len((x.s + x.d) * c.st)), gr = c.seed * 1.7; let k = -1, t0 = 0, cur = hz(ns[0].m), a = 0, p = 0, q = 0, w = 0;
        for (let i = 0; i < N; i++) {
          while (k + 1 < ns.length && i >= at[k + 1]) { k++; t0 = i; if (!ns[k].to) cur = hz(ns[k].m); } const x = ns[Math.max(0, k)], on = k >= 0 && i < off[k], t = (i - t0) / sr;
          cur += (hz(x.m) - cur) * (1 - Math.exp(-1 / (0.045 * sr))); a += ((on ? x.v * (0.86 + 0.34 * Math.exp(-t / 0.05)) : 0) - a) * (1 - Math.exp(-1 / ((on ? 0.004 : 0.022) * sr)));
          p += cur / sr; if (p >= 1) p -= 1; q += cur * 1.006 / sr; if (q >= 1) q -= 1; w += cur / sr; src[i] = 0.62 * saw(p, cur / sr) + 0.40 * saw(q, cur * 1.006 / sr) + (p < 0.5 ? 0.22 : -0.22); sub[i] = Math.sin(TAU * w) + 0.30 * Math.sin(2 * TAU * w); am[i] = a;
          if (!(i & 31)) { const u = cl(t / Math.max(0.06, x.d * c.st * 0.8)), V = VOW[x.w[0]], W = VOW[x.w[1]], e = 1 + 0.7 * c.au * Math.exp(-t / 0.05); f1[i >> 5] = mix(V[0], W[0], u) * (0.72 + 0.30 * c.au) * e; f2[i >> 5] = mix(V[1], W[1], u) * (0.72 + 0.30 * c.au); }
        }
        const b1 = src.slice(), b2 = src.slice(), lo = src.slice(); svf(b1, 'bp', t => f1[Math.min(f1.length - 1, t * sr >> 5)], 4.2); svf(b2, 'bp', t => f2[Math.min(f2.length - 1, t * sr >> 5)], 5); svf(lo, 'lp', 190, 0.8);
        const y = A(N); for (let i = 0; i < N; i++) { const t = i / sr, gurgle = 1 + 0.30 * Math.sin(TAU * 15 * t + 2.2 * Math.sin(TAU * 3.1 * t + gr)) * Math.sin(TAU * 0.9 * t + gr); y[i] = Math.tanh((0.62 * lo[i] + (1.5 * b1[i] + 0.95 * b2[i]) * gurgle) * am[i] * 2.1) * 0.58 + sub[i] * am[i] * 0.48; }
        svf(y, 'hp', 32, 0.7); return tail([y]);
      },
      // хлюпанье вместо хэта: два-три пузырька и мокрый щелчок; высота — из фа минора, поэтому такт хлюпает нотами
      squish(c) {
        const o = two(len(c.n * c.st + 0.16)), r = rng(c.seed + 7), P = [349, 415, 466, 523, 622, 698];
        for (const x of c.notes) { const at = len(x.s * c.st + 0.002 + 0.004 * r()), pan = (r() - 0.5) * 0.9, f = P[Math.floor(r() * 6)] * (x.v > 0.8 ? 1 : 1.5), m = x.v > 0.5 ? 3 : 2; for (let i = 0; i < m; i++) put(o, bubble(f * (1 + 0.5 * i * r()), 0.034 + 0.03 * r(), 1.6 + 0.9 * r()), at + len(i * (0.016 + 0.014 * r())), x.v * (0.62 - 0.16 * i), pan); const z = noise(len(0.018), r); for (let i = 0; i < z.length; i++) z[i] *= (1 - i / z.length) ** 3; svf(z, 'bp', 1500, 1); put(o, z, at, 0.7 * x.v, pan); }
        return tail(o);
      },
      // шлепок мокрой ладонью по мясу: хлопок, глухое тело, следом чавкает
      slap(c) {
        const o = two(len(c.n * c.st + 0.34));
        for (const x of c.notes) { const r = rng(c.seed * 3 + x.s), at = len(x.s * c.st); for (const [d, v, pan] of [[0, 0.55, -0.35], [0.011, 1, 0.1], [0.023, 0.5, 0.4]]) { const z = noise(len(0.15), r); svf(z, 'bp', t => 420 + 1100 * Math.exp(-t / 0.018), 0.9); for (let i = 0; i < z.length; i++) z[i] *= Math.exp(-i / sr / 0.030) * Math.min(1, i / (0.0012 * sr)); put(o, z, at + len(d), 1.5 * v * x.v, pan); } const n = len(0.16), y = A(n); let p = 0; for (let i = 0; i < n; i++) { const t = i / sr; p += (112 + 120 * Math.exp(-t / 0.014)) / sr; y[i] = Math.sin(TAU * p) * Math.exp(-t / 0.038); } put(o, y, at, 0.8 * x.v); for (let i = 0; i < 5; i++) put(o, bubble(300 + 420 * r(), 0.03 + 0.05 * r(), 1.5 + r()), at + len(0.035 + 0.11 * r()), 0.30 * x.v, r() * 1.2 - 0.6); }
        return tail(o);
      },
      // кости: сухие рёбра-ксилофон, у каждой своя нота
      bones(c) {
        const o = two(len(c.n * c.st + 0.3)), P = [349.2, 415.3, 466.2, 523.3, 622.3, 698.5];
        for (const x of c.notes) { const r = rng(x.s + c.seed), f = P[x.i % 6] * (1 + 0.006 * (r() - 0.5)), n = len(0.24), y = A(n); for (const [m, g, d] of [[1, 1, 0.062], [2.71, 0.52, 0.030], [5.15, 0.26, 0.013]]) { const w = TAU * f * m / sr, ph = r() * 6; for (let i = 0; i < n; i++) y[i] += g * Math.sin(w * i + ph) * Math.exp(-i / sr / d); } for (let i = 0; i < 40; i++) y[i] *= i / 40; const z = noise(len(0.006), r); svf(z, 'bp', 1900, 1.4); for (let i = 0; i < z.length; i++) y[i] += z[i] * 0.5 * (1 - i / z.length); put(o, y, len(x.s * c.st + 0.003), x.v * 0.6, x.i % 2 ? 0.5 : -0.5); }
        return tail(o);
      },
      // личинки: сухая стрекочущая очередь щелчков
      chitter(c) {
        const o = two(len(c.n * c.st + 0.4));
        for (const x of c.notes) { const r = rng(x.i * 11 + 5), m = 7 + x.i * 2, f = 1300 + 260 * x.i, pan = [-0.7, 0.65, -0.4, 0.5][x.i % 4]; let at = len(x.s * c.st); for (let i = 0; i < m; i++) { const z = noise(len(0.014), r); svf(z, 'bp', f * (0.9 + 0.3 * r()), 5); for (let j = 0; j < z.length; j++) z[j] *= Math.exp(-j / sr / 0.0035); put(o, z, at, 7 * x.v * Math.sin((i + 0.6) / m * Math.PI), pan); at += len(0.016 + 0.020 * (i / m) + 0.006 * r()); } }
        return tail(o);
      },
      // удары сердца для дроби перед боем — короче и суше
      roll(c) { const o = two(len(c.n * c.st + 0.2)); for (const x of c.notes) { const r = rng(x.i + 2), n = len(0.11), y = A(n), z = noise(n, r); let p = 0; svf(z, 'bp', 520, 1); for (let i = 0; i < n; i++) { const t = i / sr; p += (150 + 90 * Math.exp(-t / 0.012)) / sr; y[i] = (Math.sin(TAU * p) + 1.1 * z[i]) * Math.exp(-t / 0.024); } put(o, y, len(x.s * c.st), x.v, x.i % 2 ? 0.25 : -0.25); } return tail(o); },
      // капля: снизу вверх — и звенит
      drip(c) { const o = two(len(c.n * c.st + 0.9)); for (const x of c.notes) { const f = hz(x.m), n = len(0.8), y = A(n); let p = 0; for (let i = 0; i < n; i++) { const t = i / sr; p += f * (1 - 0.30 * Math.exp(-t / 0.011)) / sr; y[i] = (Math.sin(TAU * p) + 0.16 * Math.sin(2.76 * TAU * p) * Math.exp(-t / 0.03)) * Math.min(1, t / 0.002) * (0.75 * Math.exp(-t / 0.055) + 0.25 * Math.exp(-t / 0.24)); } put(o, y, len(x.s * c.st), x.v, x.s % 4 < 2 ? -0.25 : 0.3); } return tail(o); },
      // нерв: электрический щипок, искра и стеклянная нота
      nerve(c) { const o = two(len(c.n * c.st + 0.5)); for (const [j, x] of c.notes.entries()) { const f = hz(x.m), n = len(0.42), y = A(n), I = 0.6 + 1.4 * c.au; for (let i = 0; i < n; i++) { const t = i / sr, w = TAU * f * t; y[i] = Math.sin(w + I * (Math.exp(-t / 0.022) + 0.08) * Math.sin(w * 2.005)) * Math.min(1, t / 0.0015) * (0.7 * Math.exp(-t / 0.050) + 0.3 * Math.exp(-t / 0.15)); } const z = bubble(2300, 0.010, 0.35, 0.35); for (let i = 0; i < z.length; i++) y[i] += z[i]; put(o, y, len(x.s * c.st), x.v * 0.8, j & 1 ? 0.5 : -0.5); } return tail(o); },
      // лёгкие: такт вдох, такт выдох. Аккорд раскрывается и темнеет вместе с дыханием, поверх — воздух через приоткрытый рот
      lung(c) {
        const D = c.n * c.st, N = len(D + 0.5), o = two(N), r = rng(c.ns[0] + 3), g = t => { const u = t / D; return u < 0.5 ? ease(u * 2) : ease(cl(2 - u * 2)); };
        for (const [j, m] of c.ns.entries()) for (let v = 0; v < 6; v++) { const f = hz(m) * 2 ** (((v - 2.5) * 4.6 + 2 * r()) / 1200), pan = (v & 1 ? 1 : -1) * (0.3 + 0.12 * v), L = 0.12 * Math.sqrt((1 - pan) / 2) * (j ? 1 : 1.25), R = 0.12 * Math.sqrt((1 + pan) / 2) * (j ? 1 : 1.25), dp = TAU * (0.2 + 0.3 * r()) / sr; let p = r(), d = r() * 6; for (let i = 0; i < N; i++) { d += dp; const dt = f * (1 + 0.0024 * Math.sin(d)) / sr; p += dt; if (p >= 1) p -= 1; const y = saw(p, dt); o[0][i] += y * L; o[1][i] += y * R; } }
        o.forEach((y, k) => {
          svf(y, 'lp', t => 260 + 1250 * g(t), 0.8); const z = noise(N, r), w = z.slice(); svf(z, 'bp', t => { const u = t / D; return u < 0.5 ? 620 + 800 * u * 2 : 1150 - 800 * cl(u * 2 - 1); }, 1.6); svf(w, 'bp', t => (t / D < 0.5 ? 2100 : 1700), 2.4);
          for (let i = 0; i < N; i++) { const t = i / sr, u = t / D, air = u < 0.47 ? ease(u / 0.47) ** 1.4 * 0.75 : u < 0.53 ? 0.75 * (1 - (u - 0.47) / 0.06) : u < 1 ? Math.sin(cl((u - 0.53) / 0.47) ** 0.6 * Math.PI) : 0, e = Math.min(1, t / 0.45) * (t > D ? 1 - (t - D) / 0.5 : 1); y[i] = (y[i] * (0.50 + 0.62 * g(t)) + (z[i] * 0.34 + w[i] * 0.10) * air * (k ? 0.9 : 1)) * e * c.v; }
        }); return tail(o);
      },
      // голос матери: связки через рот, который переходит с гласной на гласную; ноты связаны скольжением, дрожит на долгих. h — второй голос, grit — хрип
      voice(c) {
        const N = len(c.n * c.st + 0.6), o = two(N);
        for (const h of [0, 1]) {
          const ns = c.notes.filter(x => !!x.h === !!h); if (!ns.length) continue; const at = ns.map(x => len(x.s * c.st)), off = ns.map(x => len((x.s + x.d) * c.st));
          for (const [who, det, form, late, pan] of h ? [[2, -4, 1.08, 0.010, 0.35]] : [[0, 0, 1, 0, -0.10], [1, 9, 0.94, 0.019, 0.22]]) {
            const kid = ns[0].kid ? 1.30 : 1; // детский рот меньше — и звук его тоньше
            const r = rng(31 + who), L = len(late), y = A(N), F = [0, 1, 2].map(() => A((N >> 5) + 1)), Gs = [0, 1, 2].map(() => A((N >> 5) + 1)), am = A(N); let k = -1, t0 = 0, cur = (!h && c.from) || ns[0].m - 1.5, a = 0, p = r(), vp = r() * 6, lp = 0, s2 = 0;
            for (let i = 0; i < N - L; i++) {
              while (k + 1 < ns.length && i >= at[k + 1]) { k++; t0 = i; } const x = ns[Math.max(0, k)], on = k >= 0 && i < off[k], t = (i - t0) / sr, u = cl(t / (x.d * c.st));
              if (!(i & 15)) { cur += (x.m - (x.fall ? 7 * u * u : 0) - cur) * (1 - Math.exp(-16 / (0.034 * sr))); vp += TAU * 5.1 * 16 / sr; } const wob = cl((t - 0.22) / 0.4) * 0.20 * Math.sin(vp + who), f = hz(cur + wob + det / 100) * (1 + 0.0018 * Math.sin(i / sr * 9 + who * 2)), dt = f / sr; p += dt; if (p >= 1) { p -= 1; s2 ^= 1; }
              a += ((on ? x.v * (0.78 + 0.22 * Math.sin(Math.PI * u ** 0.7)) : 0) - a) * (1 - Math.exp(-1 / ((on ? 0.030 : 0.11) * sr))); am[i + L] = a;
              const g = x.grit || 0, src = saw(p, dt) * (1 - g * 0.55 * s2) + (r() * 2 - 1) * (0.10 + 0.25 * g); lp += 0.24 * (src - lp); y[i + L] = lp;
              if (!(i & 31)) { const V = VOW[x.w], W = ns[k + 1] ? VOW[ns[k + 1].w] : VOW[x.w === 'm' ? 'm' : 'u'], z = ease(cl((u - 0.55) / 0.45)) * 0.6, e = (i + L) >> 5; for (let q = 0; q < 3; q++) { F[q][e] = Math.max(mix(V[q], W[q], z) * form * kid, q ? 0 : f * 1.02); Gs[q][e] = mix(V[q + 3], W[q + 3], z); } }
            }
            const out = A(N), last = (N >> 5); for (let q = 0; q < 3; q++) { const b = y.slice(); svf(b, 'bp', t => F[q][Math.min(last, t * sr >> 5)] || 500, [7, 9, 11][q]); for (let i = 0; i < N; i++) out[i] += b[i] * Gs[q][Math.min(last, i >> 5)]; } for (let i = 0; i < N; i++) out[i] = Math.tanh((out[i] * 1.5 + y[i] * 0.10) * am[i] * 1.5); put(o, out, 0, h ? 0.62 : who ? 0.42 : 0.72, pan);
          }
        } return tail(o);
      },
      // выкрик хора: «ха!» на весь аккорд
      shout(c) { const o = two(len(c.n * c.st + 0.5)), r = rng(77); for (const x of c.notes) { const n = len(x.d * c.st + 0.3), hold = x.d * c.st; for (const [j, m] of x.ns.entries()) for (let v = 0; v < 3; v++) { const y = A(n), f = hz(m) * 2 ** ((v - 1) * 11 / 1200); let p = r(), lp = 0; for (let i = 0; i < n; i++) { const t = i / sr, dt = f * (1 - 0.05 * Math.exp(-t / 0.03)) / sr; p += dt; if (p >= 1) p -= 1; lp += 0.3 * (saw(p, dt) + (r() * 2 - 1) * 0.35 * Math.exp(-t / 0.03) - lp); y[i] = lp; } const a = y.slice(), b = y.slice(); svf(a, 'bp', t => 560 + 260 * Math.min(1, t / 0.07), 5); svf(b, 'bp', 1180, 6); for (let i = 0; i < n; i++) { const t = i / sr; y[i] = (a[i] + 0.6 * b[i] + 0.06 * y[i]) * Math.min(1, t / 0.006) * (t < hold ? 0.45 + 0.55 * Math.exp(-t / 0.10) : 0.45 * Math.exp(-(t - hold) / 0.06)); } put(o, y, len(x.s * c.st), 0.5 * x.v, (v - 1) * 0.6 + (j - 1) * 0.15); } } return tail(o); },
      // дрожь: тесное созвучие, которое трясёт всё сильнее; громкость ведёт опасность в игре
      shiver(c) { const D = c.d * c.st, N = len(D + 0.4), o = two(N), r = rng(c.ns[1] + 9); for (const m of c.ns) for (let v = 0; v < 4; v++) { const f = hz(m) * 2 ** (((v - 1.5) * 9 + 4 * r()) / 1200), pan = (v - 1.5) / 2, L = 0.16 * Math.sqrt((1 - pan) / 2), R = 0.16 * Math.sqrt((1 + pan) / 2); let p = r(); for (let i = 0; i < N; i++) { const dt = f * (1 + 0.004 * Math.sin(i / sr * (7 + v))) / sr; p += dt; if (p >= 1) p -= 1; const y = saw(p, dt); o[0][i] += y * L; o[1][i] += y * R; } } o.forEach((y, k) => { svf(y, 'bp', t => 800 + 900 * (t / D), 0.9); for (let i = 0; i < N; i++) { const t = i / sr, u = cl(t / D); y[i] *= (0.28 + 0.72 * u * u) * (0.62 + 0.38 * Math.sin(TAU * 7.6 * t + k * 0.7)) * Math.min(1, t / 0.5) * (t > D ? Math.exp(-(t - D) / 0.07) : 1); } }); return tail(o); },
      // глоток: часть проглочена, началась следующая
      gulp(c) { const D = c.d * c.st, o = two(len(D + 0.3)), r = rng(5); for (let i = 0; i < 9; i++) { const u = i / 8, at = D * (0.42 + 0.56 * u ** 0.8); put(o, bubble(640 * 0.42 ** u * (0.9 + 0.2 * r()), 0.09 + 0.07 * u, 0.62 + 0.25 * r()), len(at), 0.42 + 0.4 * u, 0.5 * Math.sin(i * 2)); } const n = len(D), z = noise(n, r); svf(z, 'bp', t => 300 + 900 * Math.sin(Math.PI * cl(t / D)), 2.2); for (let i = 0; i < n; i++) z[i] *= Math.sin(Math.PI * i / n) ** 3; put(o, z, 0, 0.5); return tail(o); },
      // вдох, который обрывается: вместо шумового взлёта
      gasp(c) { const D = c.d * c.st, N = len(D), o = two(N), r = rng(13); o.forEach((y, k) => { const z = noise(N, r), w = z.slice(), x = z.slice(); svf(z, 'bp', t => 420 * 3.4 ** (t / D), 1.7); svf(w, 'bp', t => 1000 * 2.1 ** (t / D), 2.4); svf(x, 'lp', 260, 1); for (let i = 0; i < N; i++) { const u = i / N, rasp = 1 + 0.35 * Math.sin(TAU * (19 + 16 * u) * i / sr + k); y[i] = (z[i] * 1.2 + w[i] * 0.22 + x[i] * 0.5) * u ** 1.7 * rasp * 1.3; } }); return tail(o); },
      exhale(c) { const D = c.d * c.st, N = len(D), o = two(N), r = rng(17); o.forEach(y => { const z = noise(N, r), w = z.slice(); svf(z, 'bp', t => 300 + 620 * Math.exp(-t / (D * 0.3)), 1.5); svf(w, 'bp', t => 700 + 900 * Math.exp(-t / (D * 0.25)), 2.2); for (let i = 0; i < N; i++) { const u = i / N; y[i] = (z[i] * 1.2 + w[i] * 0.4) * Math.min(1, u / 0.06) * (1 - u) ** 1.6 * 1.3; } }); return tail(o); },
      // крик, с которого начинается бой: три хриплых голоса сползают вниз
      scream(c) { const D = c.d * c.st, N = len(D + 0.3), o = two(N); for (const [j, m] of [72, 77.4, 83].entries()) { const r = rng(61 + j), y = A(N); let p = r(), lp = 0, s2 = 0; for (let i = 0; i < N; i++) { const t = i / sr, u = cl(t / D), f = hz(m + 2.5 * Math.sin(Math.PI * Math.min(1, u * 2.4)) - 9 * u * u + 0.35 * Math.sin(t * 31 + j)), dt = f / sr; p += dt; if (p >= 1) { p -= 1; s2 ^= 1; } lp += 0.34 * (saw(p, dt) * (1 - 0.55 * s2) + (r() * 2 - 1) * 0.55 - lp); y[i] = lp; } const a = y.slice(), b = y.slice(); svf(a, 'bp', t => 700 + 260 * Math.sin(Math.PI * cl(t / D)), 4); svf(b, 'bp', 1350, 5); for (let i = 0; i < N; i++) { const t = i / sr, u = cl(t / D); y[i] = Math.tanh((a[i] + 0.55 * b[i]) * 1.6) * Math.min(1, t / 0.02) * (1 - u) ** 1.3; } put(o, y, 0, 0.42, (j - 1) * 0.6); } return tail(o); },
    };
    // тук и тук: низ садится на тонику, в середине — толчок плоти, который слышно и из телефона
    const beat = dub => { const r = rng(dub + 3), n = len(dub ? 0.26 : 0.40), y = A(n), z = noise(n, r); svf(z, 'bp', dub ? 430 : 330, 1.3); let p = 0, q = 0; for (let i = 0; i < n; i++) { const t = i / sr; p += ((dub ? 58 : 43.65) + (dub ? 60 : 74) * Math.exp(-t / (dub ? 0.017 : 0.024))) / sr; q += ((dub ? 168 : 118) + 105 * Math.exp(-t / 0.018)) / sr; y[i] = Math.tanh(1.55 * (Math.sin(TAU * p) * (dub ? 0.8 : 1.05) * Math.exp(-t / (dub ? 0.062 : 0.125)) + 0.95 * Math.sin(TAU * q) * Math.exp(-t / (dub ? 0.034 : 0.048)) + 1.7 * z[i] * Math.exp(-t / 0.024))) * Math.min(1, t / 0.0025) * (1 - i / n); } return [y]; };
    return { run: (k, a) => (k === 'lub' ? beat(0) : k === 'dub' ? beat(1) : ORG[k] ? ORG[k](a) : S.run(k, a)) };
  }

  // ---------- Сведение: громкость слоёв, срез низа, мягкость верха, место ----------
  const LEVEL = { kick: 1.25, clap: 0.85, hat: 0.60, ohat: 0.50, perc: 0.40, snare: 0.9, fx: 0.70, bass: 1.0, acid: 0.78, arp: 0.40, pluck: 0.60, lead: 0.36, gate: 0.80, pad: 0.60, str: 0.9, choir: 0.75 };
  const LOWCUT = { clap: 90, hat: 260, ohat: 700, perc: 240, snare: 90, arp: 300, pluck: 260, lead: 200, gate: 240, pad: 120, str: 320, choir: 210, acid: 130, fx: 90 };
  const SOFT = { hat: -1, clap: -3, ohat: -4, perc: -3, acid: -4, arp: -5, pluck: -2, lead: -1, gate: -3, pad: -2, str: -4, choir: -2, fx: -7, bass: -2, kick: -3 };
  const PLACE = { acid: -0.22, perc: 0.12, pluck: 0.18, arp: 0.10, str: -0.06 };
  const TUNE = { LEVEL, LOWCUT, SOFT, PLACE };

  // Инструмент слоя
  const PLAY = { bass: 'gut', acid: 'acid', hat: 'squish', clap: 'slap', perc: 'bones', ohat: 'chitter', snare: 'roll', pluck: 'drip', arp: 'nerve', lead: 'voice', gate: 'shout' };
  // План для дирижёра и таблица кусков — в том же виде, что у морей (worker.js plan)
  function plan(T) {
    const jobs = [], ids = new Map(), st = T.step, clips = Array.from({ length: T.total }, () => []), hits = T.hit, notes = Array.from({ length: T.total }, () => []), a = {}, q2 = x => Math.round(x * 50) / 50;
    for (const k of ['lead', 'pad', 'arp', 'hp', 'wet', 'lvl']) a[k] = new Float32Array(T.total);
    for (let s = 0; s < T.total; s++) { const x = auto(T, s); for (const k in a) a[k][s] = x[k]; }
    const put = (s, l, k, arg, n, v = 1) => { const key = k + JSON.stringify(arg); if (!ids.has(key)) { ids.set(key, jobs.length); jobs.push({ l, k, a: arg }); } clips[s].push({ id: ids.get(key), l, st: s, len: n, v }); };
    let from = null;
    for (const l in PLAY) for (let b = 0; b < T.bars; b++) {
      const ns = T.lane[l]?.[b]; if (!ns?.length) { if (l === 'lead') from = null; continue; } const n = ns.slice().sort((x, y) => x.s - y.s || (x.h || 0) - (y.h || 0)), arg = { n: 16, st, notes: n };
      if (l === 'acid') { arg.au = Array.from({ length: 17 }, (_, i) => q2(auto(T, Math.min(T.total - 1, b * 16 + i)).acid)); arg.sq = false; }
      if (l === 'bass') { arg.au = q2(auto(T, b * 16).bas); arg.seed = b % 4; } if (l === 'arp') arg.au = q2(auto(T, b * 16).arp); if (/hat|clap|perc/.test(l)) arg.seed = b % 4;
      if (l === 'lead') { const m = n.filter(x => !x.h); if (from && m[0].s === 0) arg.from = from; const z = m.at(-1); from = z.s + z.d > 15 ? z.m : null; }
      put(b * 16, l, PLAY[l], arg, 16);
      for (const x of n) { const at = b * 16 + Math.floor(x.s), v = Math.min(1, x.v), d = Math.max(0.05, (x.d || 1) * st), L = { bass: 'bass', acid: 'pluck', arp: 'pluck', pluck: 'lead', lead: 'lead', gate: 'stab', hat: 'hat', ohat: 'hat', clap: 'snare', snare: 'snare', perc: 'perc' }[l]; if (!x.h) notes[at].push([l, L, { bass: 0.8, acid: 0.55, arp: 0.5, pluck: 0.7, lead: 0.9, gate: 0.6, hat: 0.5, ohat: 0.4, clap: 0.75, snare: 0.5, perc: 0.55 }[l] * v, l === 'gate' ? x.ns[0] : x.m, d]); }
    }
    for (let s = 0; s < T.total; s++) {
      for (const [l, k, arg, n, v] of T.long[s]) { const d = arg.d || n; put(s, l, k, k === 'choir' ? { n: d, st, notes: [{ ns: arg.ns, d, v: arg.v }] } : { ...arg, n, st }, n, v); if (l === 'pad') notes[s].push(['pad', 'pad', 0.7, arg.ns[0], n * st]); if (k === 'scream') notes[s].push(['fx', 'crash', 0.8]); }
      for (const [k, v] of T.hit[s]) if (k !== 'boom') notes[s].push(['kick', 'kick', (k === 'lub' ? 0.85 : 0.4) * Math.min(1, v)]);
      if (s % 16 === 0 && (!s || T.harm[s >> 4] !== T.harm[(s >> 4) - 1] || s % 128 === 0)) { let m = 55; while (m % 12 !== CH[T.harm[s >> 4]][0]) m++; notes[s].push(['', 'chord', 1, m, 16 * st]); }
    }
    return { jobs, plan: { name: T.name, bpm: T.bpm, step: st, total: T.total, bars: T.bars, key: T.key, clips, hits, notes, auto: a, secs: T.secs, duck: [0.46, 2.6, 0.42], chords: T.harm.map(n => ({ name: n, root: CH[n][0], pcs: CH[n][1], sc: CH[n][2] })) } };
  }
  return { compose, plan, organs, TUNE, THEME, CH, SECS };
})();
/* global module */
if (typeof module !== 'undefined') module.exports = HIVE; // проверки в Node
