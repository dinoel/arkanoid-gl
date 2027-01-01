'use strict';
// node --test tests/music.test.cjs — партитуры, дирижёр и контракт цветомузыки, без браузера и звука.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { game } = require('./headless.cjs');
const ROOT = path.resolve(__dirname, '..'), GAME = game();

// Дирижёр с настоящими партитурами и оркестром, который не звучит, а записывает
function rig(piece = 'sea1', o = {}, intensity = 0.4) {
  const calls = [], log = [], timers = new Set(), c = { currentTime: 0 };
  const sandbox = { window: {}, console, document: { hidden: false },
    setInterval: fn => { timers.add(fn); return fn; }, clearInterval: fn => timers.delete(fn) };
  vm.createContext(sandbox);
  const load = file => vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', file), 'utf8'), sandbox, { filename: file });
  for (const f of ['util.js', 'music-bank.js', 'score.js']) load(f);
  const AK = sandbox.window.AK, O = AK.Orchestra = { ready: true, wanted: new Set() };
  let stages = 0;
  Object.assign(O, {
    init() {}, gate: on => log.push(['gate', on]), water: k => log.push(['water', k]), dip: () => log.push(['dip']), turn: () => 1, spin: (...a) => log.push(['spin', ...a]),
    want: names => names.forEach(n => O.wanted.add(n)), settled: () => O.ready,
    stage() {
      const id = ++stages, parts = new Set();
      return {
        part(key) { assert.ok(!parts.has(key), 'партия заведена один раз: ' + key); parts.add(key); },
        note(key, set, t, m, d, v) { assert.ok(parts.has(key)); calls.push({ stage: id, key, set, t, m, d, v, at: c.currentTime }); },
        hit(key, set, name, t, v) { assert.ok(parts.has(key)); calls.push({ stage: id, key, set, name, t, v, at: c.currentTime }); },
        leave: sec => log.push(['leave', id, sec, c.currentTime]),
      };
    },
  });
  AK.A = { playing: true, musicOn: true };
  load('music.js');
  const M = AK.Music;
  M.setIntensity(intensity); M.scene(piece, o); M.init(c);
  const tick = () => { for (const f of timers) f(); };
  const run = (sec, each = () => {}) => {
    const to = c.currentTime + sec;
    while (c.currentTime < to - 1e-9) { c.currentTime = Math.min(to, c.currentTime + 0.025); tick(); each(c.currentTime); }
  };
  return { AK, M, O, calls, log, c, run, tick, timers };
}
const SCORE = rig().AK.Score, BANK = rig().AK.MBank, NAMES = Object.keys(SCORE);
const spanOf = (M, name) => { const p = SCORE[name], c = M.compile(name); return (c.bar / c.spb) * 60 / p.bpm; }; // длина такта, с

test('у каждого моря, босса и режима своя пьеса, и называется она как место в игре', () => {
  const { M } = rig();
  GAME.Seas.LIST.forEach((sea, i) => {
    assert.equal(SCORE['sea' + (i + 1)].t, sea.name);
    assert.equal(GAME.Seas.of(sea.boss), i + 1);
    assert.ok(SCORE['boss' + (i + 1)].boss, 'бой ' + sea.boss);
    assert.ok(SCORE['boss' + (i + 1)].bpm >= SCORE['sea' + (i + 1)].bpm, 'бой не медленнее моря: ' + sea.name);
  });
  for (const n of ['menu', 'puzzle', 'cavalry', 'geode', 'awake', 'disco', 'dawn', 'ships', 'win', 'over']) assert.ok(SCORE[n], n);
  // мелодии у всех свои — только в последнем море возвращается главная тема; первые голоса соседних морей разные
  const tunes = NAMES.filter(n => n !== 'menu').map(n => SCORE[n].A.m);
  assert.equal(new Set(tunes).size, NAMES.length - 1);
  assert.equal(SCORE.sea10.A.m, SCORE.menu.A.m);
  for (let i = 1; i < 10; i++) assert.notEqual(M.compile('sea' + i).lead[0][0].set, M.compile('sea' + (i + 1)).lead[0][0].set);
});

// Два звука под одним именем — второй молча затирает первый; имя, которого нет, молчит само
test('у каждого звука своё имя, и всё, что игра просит сыграть, существует', () => {
  const dir = path.join(__dirname, '..', 'js'), named = [...fs.readFileSync(path.join(dir, 'audio.js'), 'utf8').matchAll(/^  A\.(\w+) = /gm)].map(m => m[1]);
  assert.deepEqual(named.filter((n, i) => named.indexOf(n) !== i), [], 'одно имя на два звука');
  const asked = new Set(fs.readdirSync(dir).flatMap(f => [...fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/\bsfx\('(\w+)'/g)].map(m => m[1])));
  assert.ok(asked.size > 60); assert.deepEqual([...asked].filter(n => !named.includes(n)), [], 'такого звука нет');
});

test('игра просит музыку по месту: море и уровень, босс, головоломка, корабли', () => {
  const seen = [];
  GAME.A.scene = (name, o = {}) => seen.push([name, o.stage, o.up, o.next]);
  const G = GAME.G, S = GAME.Seas;
  for (const level of [1, 2, 3, 4, 5, 18, 40, 41, 44]) { G.newGame(7, false, level, 'classic'); }
  assert.deepEqual(seen, [['sea1', 1, 0, null], ['sea1', 2, 0, null], ['sea1', 3, 0, 'boss1'], ['boss1', undefined, 0, 'sea2'], ['sea2', 1, 0, null],
    ['sea5', 2, 0, null], ['boss10', undefined, 0, 'sea1'], ['sea1', 1, 2, null], ['boss1', undefined, 2, 'sea2']]);
  seen.length = 0;
  G.newGame(7, false, 1, 'mine'); G.newGame(7, false, GAME.Puzzle.levelOf(0), 'puzzle'); G.newGame(7, true);
  assert.deepEqual(seen.map(x => x[0]), ['ships', 'puzzle'], 'игра за заставкой меню музыку не просит');
  // «Морская кавалерия»: свой марш, и с каждой парой выходов оркестр полнее
  seen.length = 0;
  G.newGame(7, false, GAME.Puzzle.levelOf(GAME.Levels.findIndex(l => l.look === 'cavalry')), 'puzzle');
  for (let i = 0; i < 8; i++) { G.cav.units = []; G.cav.more = null; G.cav.phase = 'rest'; G.cav.rest = 0; G.update(1 / 60); }
  assert.deepEqual(seen.map(x => x.slice(0, 2)), [['cavalry', undefined], ...[1, 1, 2, 2, 3, 3, 4, 4].map(n => ['cavalry', n])]);
  assert.equal(S.of('нет такого'), 0);
});

test('партитуры сходятся: такты полны, аккорды читаются, ленты на месте, ноты — в диапазоне записей', () => {
  const { M } = rig();
  for (const name of NAMES) {
    const c = M.compile(name);
    for (const set of c.sets) {
      assert.ok(BANK[set], `${name}: нет разметки ${set}`);
      const tape = fs.readFileSync(path.join(ROOT, 'audio', set + '.mp3'));
      assert.ok(tape.length > 5000, set);
      assert.equal(BANK[set].v, require('crypto').createHash('md5').update(tape).digest('hex').slice(0, 6), set + ': лента и разметка из разных версий');
    }
    for (const s in c.sec) {
      const S = c.sec[s], total = S.bars * c.bar;
      assert.equal(S.chords.reduce((a, x) => a + x.d, 0), total, `${name} ${s}: аккорды`);
      let end = 0;
      for (const n of S.mel) { assert.ok(n.s >= end && n.d > 0, `${name} ${s}: ноты не накладываются`); end = n.s + n.d; }
      assert.ok(S.mel.length >= S.bars, `${name} ${s}: есть что напеть`);
      const voices = S.lead ? [S.lead] : c.grow || c.lead;
      for (const v of voices.flat()) {
        const have = BANK[v.set].t.map(r => r[0]), lo = Math.min(...have) - 7, hi = Math.max(...have) + 6;
        for (const n of S.mel) assert.ok(n.m + v.up + c.up >= lo && n.m + v.up + c.up <= hi, `${name} ${s}: ${v.set} не берёт ${n.m + v.up + c.up} (${lo}…${hi})`);
      }
    }
  }
  // лишних лент нет: каждая нужна хотя бы одной пьесе
  const used = new Set(NAMES.flatMap(n => M.compile(n).sets)), files = fs.readdirSync(path.join(ROOT, 'audio')).filter(f => f.endsWith('.mp3')).map(f => f.slice(0, -4));
  assert.deepEqual(files.filter(f => !BANK[f]), []);
  assert.deepEqual(files.filter(f => !used.has(f)), [], 'ленты, которые никто не играет');
});

test('мелодии ложатся на гармонию: сильные доли — на звуках аккорда, прыжки — напевные', () => {
  const { M } = rig();
  for (const name of NAMES) {
    const c = M.compile(name);
    for (const s in c.sec) {
      const S = c.sec[s];
      let strong = 0, fit = 0, wild = 0;
      S.mel.forEach((n, i) => {
        const ch = S.chords.find(x => n.s >= x.s && n.s < x.s + x.d).ch;
        if (n.s % (c.bar / 2) === 0) { strong++; if (ch.pcs.includes(((n.m % 12) + 12) % 12)) fit++; }
        if (i && Math.abs(n.m - S.mel[i - 1].m) > 12) wild++;
      });
      assert.ok(fit / strong >= 0.75, `${name} ${s}: ${fit} из ${strong}`);
      assert.ok(wild <= S.mel.length * 0.05, `${name} ${s}: прыжков больше октавы — ${wild}`);
    }
  }
});

test('каждая пьеса играется целиком, с яростью и без: ноты конечны, запас невелик, часы идут без скачков', () => {
  for (const name of NAMES) for (const mad of SCORE[name].boss ? [false, true] : [false]) {
    const q = rig(name, { stage: 3 }, 0.8);
    q.run(1); if (mad) q.M.rage(true);
    let last = null, starved = 0;
    q.run(50, now => {
      const k = q.M.clock(now);
      if (!k) { starved++; return; }
      if (last !== null) assert.ok(k.beat >= last - 1e-6 && k.beat - last < 1, `${name}: доля ${last} → ${k.beat}`);
      last = k.beat;
      assert.ok(k.e >= 0 && k.e <= 1 && k.bpm > 40 && k.bpm < 200);
    });
    if (!SCORE[name].once) assert.equal(starved, 0, name + ': музыка не прерывается');
    assert.ok(q.calls.length > 60, name);
    for (const e of q.calls) {
      assert.ok(Number.isFinite(e.t) && Number.isFinite(e.v) && e.v > 0 && e.v < 2, name + ' ' + e.key);
      assert.ok(e.t - e.at < 0.3 + 3.8 && e.t > e.at - 0.4, `${name} ${e.key}: ${e.t} при ${e.at}`);
      if (e.m !== undefined) assert.ok(Number.isInteger(e.m) && e.m > 20 && e.m < 110 && e.d > 0 && e.d < 20, `${name} ${e.key} ${e.m} ${e.d}`);
    }
  }
});

test('цветомузыка: каждая нота мелодии и каждый удар — вспышка в свой момент', () => {
  const q = rig('sea8', { stage: 3 }, 0.9), cues = [];
  q.run(24, now => q.M.lights(now, (name, v, m, d) => cues.push({ name, v, m, d, t: now })));
  const near = (t, name) => cues.some(e => e.name === name && e.t >= t - 0.02 && e.t < t + 0.05);
  const lead = q.calls.filter(e => e.key[0] === 'm' && e.t < 23.9), taiko = q.calls.filter(e => /^taiko/.test(e.name || '') && e.t < 23.9);
  assert.ok(lead.length > 20 && taiko.length > 10);
  for (const e of lead) assert.ok(near(e.t, 'lead'), 'нота в ' + e.t);
  for (const e of taiko) assert.ok(near(e.t, 'kick'), 'удар в ' + e.t);
  for (const e of cues) assert.ok(e.v > 0 && e.v <= 1.5 && (e.m === undefined || Number.isInteger(e.m)), JSON.stringify(e));
  for (const n of ['chord', 'pad', 'bass', 'lead', 'kick']) assert.ok(cues.some(e => e.name === n), n);
});

test('море не начинается заново: на карточке музыка под водой, с новым уровнем выныривает и крепнет', () => {
  const q = rig('sea1', { stage: 1 }, 0.35);
  q.run(20);
  const sets = () => new Set(q.calls.filter(e => e.t > q.c.currentTime - 8).map(e => e.set === 'hits' ? e.key : e.set)).size, few = sets();
  q.M.event('clear');
  assert.equal(q.M.state().calm, true);
  assert.equal(q.log.at(-1)[0], 'water');
  assert.ok(q.log.at(-1)[1] > 0.3);
  const n0 = q.calls.length;
  q.run(6);
  assert.ok(q.calls.length > n0, 'на карточке тихо, но не пусто');
  assert.ok(!q.calls.slice(n0).some(e => e.at > q.c.currentTime - 3 && e.set === 'hits' && !/^fx/.test(e.key)), 'без ударных');
  const beat = q.M.clock(q.c.currentTime).beat, stage = q.calls.at(-1).stage;
  q.M.scene('sea1', { stage: 2 });
  assert.deepEqual(q.log.at(-1), ['water', 0]);
  q.run(0.5); assert.ok(q.M.clock(q.c.currentTime).beat - beat < 3, 'такты идут дальше');
  q.M.scene('sea1', { stage: 3 }); q.run(20);
  assert.equal(q.calls.at(-1).stage, stage, 'та же пьеса');
  assert.ok(sets() > few, `оркестр полнее: ${few} → ${sets()}`);
});

test('другое море и босс — новая пьеса: старая гаснет, новая вступает меньше чем через секунду', () => {
  const q = rig('sea1', { stage: 2 });
  q.run(5); q.M.scene('sea1', { stage: 3, next: 'boss1' }); q.run(1);
  for (const s of q.M.compile('boss1').core) assert.ok(q.O.wanted.has(s), 'ленты босса — заранее: ' + s);
  for (const s of q.M.compile('over').core) assert.ok(q.O.wanted.has(s), 'и конца игры: ' + s);
  const from = q.c.currentTime, old = q.calls.at(-1).stage;
  q.M.scene('boss1'); q.run(3);
  assert.ok(q.log.some(x => x[0] === 'leave' && x[1] === old));
  const first = q.calls.find(e => e.stage > old);
  assert.ok(first.t - from < 1, 'вступление через ' + (first.t - from));
  assert.ok(!q.calls.some(e => e.stage === old && e.at > from), 'старая больше не расписывается');
  assert.equal(q.M.state().piece, 'boss1');
  // ленты ещё едут — музыка ждёт, а не играет дырявой
  q.O.ready = false; q.M.scene('sea2'); const n = q.calls.length; q.run(2);
  assert.equal(q.calls.length, n);
  q.O.ready = true; q.run(1); assert.equal(q.M.state().piece, 'sea2');
});

test('ярость босса: темп сразу быстрее, а тон выше — с начала куска', () => {
  const q = rig('boss1', {}, 0.4), bpm = SCORE.boss1.bpm;
  q.run(3); assert.equal(q.M.state().bpm, bpm);
  const root = q.M.majorRoot();
  q.M.rage(true); q.run(0.6);
  assert.ok(q.M.state().bpm > bpm * 1.04);
  q.run(45); assert.equal((q.M.majorRoot() - root + 12) % 12, 1);
  q.M.scene('sea2'); q.run(2); q.M.rage(true); q.run(1); assert.equal(q.M.state().mad, false, 'море не злится');
});

test('босс повержен: обрыв, победная пьеса, потом тихо главная тема — пока не начнётся следующее море', () => {
  const q = rig('boss2');
  q.run(6); q.M.event('bossdie'); q.run(1.5);
  const n = q.calls.length; q.run(1); assert.equal(q.calls.length, n, 'тишина');
  q.M.event('clear'); q.run(1); assert.equal(q.M.state().piece, 'win');
  q.run(14); assert.equal(q.M.state().piece, 'menu');
  q.M.scene('sea3', { stage: 1 }); q.run(2); assert.equal(q.M.state().piece, 'sea3');
  // конец игры доигрывает, хотя игра уже стоит
  q.M.event('over'); q.AK.A.playing = false; q.run(3);
  assert.equal(q.M.state().piece, 'over'); assert.ok(q.M.clock(q.c.currentTime));
  q.AK.A.menuMusic = true; q.run(20); assert.equal(q.M.state().piece, 'menu');
});

test('корабли: у рубки — тема её босса, потом фанфары до конца и снова матросская песня', () => {
  const q = rig('boss2', { next: 'ships' });
  q.run(5); q.M.event('bossdie'); q.run(1.5); q.M.event('clear'); q.M.scene('ships', { stage: 2, after: true }); q.run(1);
  assert.equal(q.M.state().piece, 'win', 'фанфары не обрываются');
  q.run(12); assert.equal(q.M.state().piece, 'ships'); assert.equal(q.M.state().stage, 2);
  q.M.event('over'); q.run(1); q.M.scene('ships', { stage: 2, after: true }); q.run(1);
  assert.equal(q.M.state().piece, 'ships', 'вторая попытка — сразу');
});

test('потеря мяча — музыка ныряет, но идёт дальше', () => {
  const q = rig('sea4', { stage: 2 });
  q.run(8); const b = q.M.clock(q.c.currentTime).beat;
  q.M.event('lose'); assert.equal(q.log.at(-1)[0], 'dip');
  q.run(0.5); assert.ok(q.M.clock(q.c.currentTime).beat > b);
});

test('накал игры добавляет инструменты, и меняются они только на границе двух тактов', () => {
  const q = rig('sea6', { stage: 1 }, 0.2), bar = spanOf(q.M, 'sea6'), seen = [];
  const watch = () => { const s = q.M.state(); if (!s || s.waiting) return; const k = s.band.join(); if (seen.at(-1)?.k !== k) seen.push({ k, n: s.band.length, bar: s.bar }); };
  q.run(bar * 6, watch); const quiet = seen.at(-1).n;
  q.M.setIntensity(1); q.run(bar * 6, watch); const loud = seen.at(-1).n;
  assert.ok(loud >= quiet + 2, `${quiet} → ${loud}`);
  for (const s of seen) assert.equal(s.bar % 2, 0, JSON.stringify(s));
});

test('заминка главного потока: сетка тактов на месте, пропущенные шаги молчат', () => {
  const q = rig('sea1', { stage: 2 });
  q.run(8);
  const sd = 60 / SCORE.sea1.bpm / 4, phase = t => { const x = (t / sd) % 1; return Math.min(x, 1 - x) * sd; };
  const t0 = q.calls.filter(e => e.key.includes('harp'))[0].t % sd, n = q.calls.length;
  q.c.currentTime += 1.2; q.tick();
  const late = q.calls.slice(n);
  assert.ok(late.length && late.every(e => e.t > q.c.currentTime - 0.3), 'ничего не звучит задним числом');
  q.run(4);
  for (const e of q.calls.slice(n).filter(e => e.key.includes('harp'))) assert.ok(phase(e.t - t0) < 0.016, 'мимо сетки: ' + e.t);
});

test('пауза и выключенная музыка: ни нот, ни вспышек, ни часов; потом — с того же места', () => {
  const q = rig('sea2', { stage: 2 });
  q.run(9); const bar = q.M.state().bar, sec = q.M.state().section;
  q.AK.A.playing = false; q.run(0.1);
  assert.deepEqual(q.log.at(-1), ['gate', false]);
  const n = q.calls.length, cues = []; q.run(5, now => q.M.lights(now, (...a) => cues.push(a)));
  assert.equal(q.calls.length, n); assert.equal(cues.length, 0); assert.equal(q.M.clock(q.c.currentTime), null);
  q.AK.A.playing = true; q.run(0.6);
  assert.ok(q.calls.length > n); assert.equal(q.M.state().section, sec); assert.ok(Math.abs(q.M.state().bar - bar) <= 1);
  q.AK.A.musicOn = false; q.run(0.1); const m = q.calls.length; q.run(1); assert.equal(q.calls.length, m);
});

test('звук кирпича — в тон музыке: из звуков аккорда и гаммы, чем дальше, тем выше', () => {
  for (const name of ['sea1', 'sea5', 'sea9', 'boss6']) {
    const q = rig(name, { stage: 2 });
    q.run(4);
    for (let k = 0; k < 12; k++) {
      q.run(0.8);
      const ch = q.M.chord(q.M.state().chord), up = q.M.compile(name).up, notes = Array.from({ length: 12 }, (_, i) => q.M.brickNote(i));
      for (let i = 1; i < 12; i++) assert.ok(notes[i] > notes[i - 1]);
      for (const m of notes) for (const pc of ch.pcs) {
        const d = (((m - up - pc) % 12) + 12) % 12;
        assert.ok(d === 0 || ch.pcs.includes((((m - up) % 12) + 12) % 12) || (d !== 1 && d !== 11), `${name} ${ch.name}: ${m}`);
      }
    }
  }
});

test('любое событие в любой миг: до первых нот, пока едут ленты, во время смены пьес и на паузе', () => {
  const EVENTS = ['lose', 'clear', 'bossdie', 'over', 'solved', 'awake', 'dawn'];
  for (const name of ['sea1', 'boss1', 'puzzle', 'cavalry', 'geode', 'disco', 'ships']) for (const ev of EVENTS) for (const when of [0, 0.03, 0.2, 2]) {
    const q = rig(name);
    if (when === 0) q.O.ready = false;
    q.run(when || 1); q.M.event(ev); q.M.calm(true); q.M.brickNote(3); q.M.majorRoot(); q.M.state(); q.M.rage(true);
    q.O.ready = true; q.M.event(ev); q.run(0.1); q.M.event(ev); q.run(0.5);
    q.AK.A.playing = false; q.run(0.1); q.M.event(ev); q.AK.A.playing = true;
    q.M.scene('sea7', { stage: 1 }); q.M.event(ev); q.M.scene('sea8', { stage: 1 }); q.run(4);
    assert.equal(q.M.state().piece, 'sea8', `${name} ${ev} ${when}`);
    assert.ok(q.M.clock(q.c.currentTime), `${name} ${ev} ${when}: музыка идёт`);
  }
});

test('кривые значения не ломают музыку, а новый запуск звука — один таймер', () => {
  const q = rig('sea1');
  q.run(2); q.M.setIntensity(NaN); q.M.setIntensity(Infinity); q.M.scene('нет такой'); q.M.event('чего-то'); q.run(2);
  assert.equal(q.M.state().piece, 'menu');
  q.M.init(q.c); assert.equal(q.timers.size, 1); q.run(2); assert.ok(q.M.clock(q.c.currentTime));
});
