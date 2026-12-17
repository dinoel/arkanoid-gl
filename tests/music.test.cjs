'use strict';
// node --test tests/music.test.cjs — composer and light-show contracts, no browser dependencies.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..');
const tonal = ['bass', 'pad', 'stab', 'pluck', 'lead'];
const drums = ['kick', 'snare', 'hat', 'perc', 'crash', 'impact', 'tom', 'shaker'];

function rig(style = 'synthwave', seed = 1234, intensity = 0.5) {
  const calls = [], other = [], timers = new Set(), c = { currentTime: 0 };
  const sandbox = { window: {}, console, document: { hidden: false },
    setInterval: fn => { timers.add(fn); return fn; }, clearInterval: fn => timers.delete(fn) };
  vm.createContext(sandbox);
  const load = file => vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', file), 'utf8'), sandbox, { filename: file });
  load('util.js'); load('music-gen.js');
  const AK = sandbox.window.AK;
  // Every synth method exists; instrument calls are recorded as the score, the rest by name.
  const synth = {};
  AK.MSynth = new Proxy(synth, { get: (t, name) => t[name] || ((...args) => {
    if (tonal.includes(name) || drums.includes(name)) calls.push({ name, args }); else other.push({ name, args });
  }) });
  AK.A = { playing: true, musicOn: true };
  load('music.js');
  const M = AK.Music;
  M.set('style', style); M.setIntensity(intensity); M.newSong(seed); M.init(c);
  const tick = () => { for (const f of timers) f(); };
  const render = (until, onCue = () => {}) => {
    while (c.currentTime < until) {
      c.currentTime = Math.min(until, c.currentTime + 0.025);
      tick(); M.lights(c.currentTime, onCue);
    }
  };
  return { AK, M, calls, other, synth, c, render, tick, timers, load };
}

test('seed reproduces composition and actual note timestamps for every style', () => {
  for (const style of rig().M.styles) {
    const a = rig(style, 808), b = rig(style, 808);
    for (const q of [a, b]) { q.render(6); q.M.queue('drop'); q.render(40); }
    assert.equal(JSON.stringify(a.calls), JSON.stringify(b.calls), style);
    assert.ok(a.calls.some(e => e.name === 'lead'), `${style}: theme enters`);
    assert.ok(a.calls.some(e => e.name === 'bass'), `${style}: bass enters`);
    assert.ok(a.calls.some(e => e.name === 'kick'), `${style}: drums enter`);
  }
});

test('every scheduled instrument has exactly one matching light cue at its audible time', () => {
  const q = rig('dnb', 42, 0.85), cues = [];
  q.M.queue('drop');
  q.render(22, (name, v, m, d) => {
    if (name !== 'chord') cues.push({ name, v, m: m && Array.isArray(m) ? Array.from(m) : m, d });
  });
  const expected = q.calls.filter(e => e.args[0] <= q.c.currentTime).sort((a, b) => a.args[0] - b.args[0]).map(({ name, args: a }) => ({
    name: name === 'tom' ? 'perc' : name === 'shaker' ? 'hat' : name,
    v: tonal.includes(name) ? a[3] : a[1],
    m: tonal.includes(name) ? (Array.isArray(a[1]) ? Array.from(a[1]) : a[1]) : undefined,
    d: tonal.includes(name) ? a[2] : undefined,
  }));
  // Cues within a frame can arrive in scheduling order (e.g. a swung hat and a chord).
  const stable = a => a.map(x => JSON.stringify(x)).sort();
  assert.deepEqual(stable(cues), stable(expected));
  const future = rig('chip'); future.tick();
  const early = []; future.M.lights(0, (...e) => early.push(e));
  assert.equal(early.length, 0, 'lookahead must not flash early');
});

test('all sections, modes and seeds produce finite notes, legal durations and a continuous clock', () => {
  for (const [i, style] of rig().M.styles.entries()) for (let seed = 1; seed <= 5; seed++) {
    const q = rig(style, seed, seed / 5);
    q.M.set('mode', q.M.modes[(i + seed) % q.M.modes.length]);
    q.M.newSong(seed);
    let beat = -1;
    for (const section of q.M.sections) {
      q.M.queue(section);
      q.render(q.c.currentTime + 12, (name, v, m, d) => {
        assert.ok(Number.isFinite(v) && v >= 0, name);
        if (m !== undefined) for (const n of Array.isArray(m) ? m : [m]) assert.ok(Number.isFinite(n) && n >= 20 && n <= 108, `${style} ${name}: ${n}`);
        if (d !== undefined) assert.ok(Number.isFinite(d) && d > 0 && d < 20, `${name}: ${d}`);
      });
      const clock = q.M.clock(q.c.currentTime);
      assert.ok(clock && clock.beat > beat, `${style} ${section}`); beat = clock.beat;
    }
  }
});

test('mute/pause/new song discard stale cues and preserve bounded scheduling on resume', () => {
  const q = rig(); q.render(1);
  q.AK.A.musicOn = false; q.tick();
  assert.equal(q.M.clock(q.c.currentTime), null);
  const stale = []; q.M.lights(100, (...a) => stale.push(a)); assert.equal(stale.length, 0);
  const n = q.calls.length; q.render(10); assert.equal(q.calls.length, n);
  q.AK.A.musicOn = true; q.render(10.3);
  assert.ok(q.calls.length > n && q.calls.slice(n).every(e => e.args[0] >= 10));
  q.M.newSong(2); const old = []; q.M.lights(10.3, (...a) => old.push(a)); assert.equal(old.length, 0);
  q.AK.A.playing = false; q.tick(); assert.equal(q.M.clock(10.3), null);
  q.AK.A.playing = true; q.render(11); assert.ok(q.M.clock(11));
  q.c.currentTime = 100; const before = q.calls.length; q.tick();
  assert.ok(q.calls.slice(before).every(e => e.args[0] >= 100), 'no burst of late notes after a stall');
});

test('a short stall of the main thread keeps the beat grid: late steps stay silent, the music re-enters in time', () => {
  const q = rig('techno', 9, 0.5); q.M.set('swing', 0); q.M.newSong(9); q.render(8);
  const step = 60 / q.M.state().bpm / 4, kicks = () => q.calls.filter(e => e.name === 'kick').map(e => e.args[0]);
  const t0 = kicks()[0];
  q.c.currentTime += 0.7; const before = q.calls.length; q.tick();   // 0.7 s without a single timer tick
  assert.ok(q.calls.slice(before).every(e => e.args[0] >= q.c.currentTime), 'nothing is scheduled in the past');
  q.render(q.c.currentTime + 4);
  for (const t of kicks()) {
    const k = (t - t0) / step;
    assert.ok(Math.abs(k - Math.round(k)) < 1e-6, `kick at ${t} is off the grid`);
  }
});

test('intensity changes arrangement within one bar; a lost ball breaks on an even bar; a clear only crashes', () => {
  const q = rig('synthwave', 19, 0.1);
  q.M.queue('drop'); q.render(4);
  const quiet = q.M.state().intensity;
  q.M.setIntensity(1); q.render(7);
  assert.ok(q.M.state().intensity > quiet + 0.35);
  q.M.event('lose');
  assert.ok(q.other.some(e => e.name === 'dip'), 'the music steps back for a moment');
  const st = q.M.state(), bar = 240 / st.bpm;
  assert.equal(st.next, 'break');
  assert.equal(st.len % 2, 0, 'the section ends on an even bar line');
  q.render(q.c.currentTime + bar * 2.6); assert.equal(q.M.state().section, 'break');
  const before = q.calls.length, next = q.M.state().next;
  q.M.event('clear');
  assert.ok(q.calls.slice(before).some(e => e.name === 'crash'));
  assert.equal(q.M.state().next, next, 'the game starts a new song next, so no build is started to be cut off');
});

test('a ball lost during a build still lands a short drop before the break', () => {
  const q = rig('dnb', 5, 0.5);
  q.M.queue('build'); q.render(3);
  assert.equal(q.M.state().section, 'build');
  q.M.event('lose');
  assert.equal(q.M.state().next, 'drop');
  const seen = [], end = q.c.currentTime + 40;
  for (let t = q.c.currentTime; t < end; t += 0.25) {
    q.render(t); const s = q.M.state(), x = s.section + ':' + s.len;
    if (seen[seen.length - 1] !== x) seen.push(x);
  }
  const i = seen.indexOf('drop:4');
  assert.ok(i > 0 && seen[i - 1].startsWith('build') && seen[i + 1].startsWith('break'), seen.join(' '));
});

test('a new song fades the previous one out; pause still stops at once', () => {
  const q = rig(), stops = [];
  q.synth.stop = (...a) => stops.push(a);
  q.render(5); q.M.newSong(3);
  assert.equal(stops.length, 1); assert.ok(stops[0][0] >= 0.05, 'fade time constant');
  q.AK.A.playing = false; q.tick();
  assert.equal(stops.length, 2); assert.ok(!(stops[1][0] > 0.01));
});

test('the game never closes a filter over the whole mix: section sweeps stay above the melody range', () => {
  for (const style of rig().M.styles) {
    const q = rig(style, 3, 0.2);
    for (const section of q.M.sections) { q.M.queue(section); q.render(q.c.currentTime + 10); }
    q.M.event('lose'); q.render(q.c.currentTime + 6);
    for (const e of q.other) {
      if (e.name === 'sweep') assert.ok(e.args[1] >= 1000, `${style}: sweep from ${e.args[1]}`);
      if (e.name === 'lpPath') for (const p of e.args[1]) assert.ok(p[0] >= 1000, `${style}: filter path down to ${p[0]}`);
      if (e.name === 'setLp') assert.ok(e.args[1] >= 10000, `${style}: filter left at ${e.args[1]}`);
    }
  }
});

test('themes: the motif returns, strong notes belong to the chord, phrases breathe and end on a long note', () => {
  const { AK } = rig(), G = AK.MGen;
  let motif = 0, total = 0;
  for (const mode of Object.keys(G.MODES)) for (let seed = 0; seed < 40; seed++) {
    const r = AK.U.rng(seed * 7 + 1), prof = G.MEL[['hook', 'anthem', 'verse', 'busy', 'riff', 'lazy'][seed % 6]];
    const harm = G.slots(G.progression(r, mode, seed % 2 ? 'A' : 'B', [['triad', 1], ['seven', 1], ['nine', 1]]), 8);
    const th = G.theme(r, harm, prof), where = `${mode} #${seed} ${th.form}`;
    assert.equal(th.length, 8, where);
    const notes = th.flat();
    assert.ok(notes.length >= 6, where + ': a tune, not three notes');
    let rests = 0;
    th.forEach((bar, bi) => {
      let end = 0;
      for (const n of bar) {
        assert.ok(Number.isFinite(n.deg) && n.deg >= prof.lo - 3 && n.deg <= prof.hi + 3, `${where}: degree ${n.deg}`);
        assert.ok(n.s >= 0 && n.s < 16 && n.len > 0 && n.len <= 16 && n.vel > 0, where);
        assert.ok(n.ch && n.ch.scale.length === 7, where + ': every note knows its chord');
        if (n.s % 8 === 0) assert.ok(G.isChordDeg(n.ch, n.deg), `${where}: bar ${bi + 1} step ${n.s} is not a chord tone`);
        end = Math.max(end, n.s + n.len);
      }
      if (end <= 12) rests++;
    });
    assert.ok(rests >= 1, where + ': no bar leaves room to breathe');
    const last = notes[notes.length - 1];
    assert.ok(last.len >= 2, where + ': ends on a held note');
    // the opening bar's rhythm comes back later in the theme
    const sig = b => th[b].map(n => n.s).join();
    total++;
    if ([2, 4, 6].some(b => sig(b) === sig(0) && th[0].length >= 2)) motif++;
  }
  assert.ok(motif >= total * 0.85, `the motif returns in ${motif}/${total} themes`);
});

test('a song has a verse and a chorus with different harmony and tunes; the drop plays the chorus theme', () => {
  for (const style of rig().M.styles) {
    const q = rig(style, 77, 0.5), th = q.M.theme();
    assert.notEqual(th.harm.src.A, th.harm.src.B, style);
    assert.notEqual(JSON.stringify(th.hook.map(b => b.map(n => [n.s, n.deg]))), JSON.stringify(th.verse.map(b => b.map(n => [n.s, n.deg]))), style);
    q.render(4); q.M.queue('drop'); q.render(q.c.currentTime + 240 / q.M.state().bpm);
    const from = q.calls.length, bar = 240 / q.M.state().bpm, t0 = q.c.currentTime;
    q.render(t0 + bar * 5);
    assert.equal(q.M.state().section, 'drop', style);
    const played = q.calls.slice(from).filter(e => e.name === 'lead').length;
    const written = th.hook.slice(0, 4).reduce((n, b) => n + b.length, 0);
    assert.ok(played >= written * 0.6, `${style}: ${played} lead notes for ${written} written`);
  }
});

test('high game intensity audibly adds rhythmic activity and brings the build forward', () => {
  const low = rig('synthwave', 77, 0.1), high = rig('synthwave', 77, 1);
  for (const q of [low, high]) { q.M.set('evolve', 0); q.M.set('modulate', 0); q.M.queue('groove'); q.render(8); }
  const activity = q => q.calls.filter(e => ['hat', 'perc', 'shaker', 'pluck', 'snare', 'kick'].includes(e.name)).length;
  assert.ok(activity(high) > activity(low), `${activity(high)} > ${activity(low)}`);
  high.render(12); low.render(12);
  assert.ok(['build', 'drop'].includes(high.M.state().section) || high.M.state().next === 'build');
  assert.equal(low.M.state().section, 'groove');
});

test('manual harmonic changes publish their new colour before the next bar', () => {
  const q = rig(); q.render(0.7); q.M.set('key', 9);
  const notes = []; q.render(1.2, (name, v, m) => { if (name === 'chord') notes.push(m); });
  assert.ok(notes.length > 0, 'new chord colour must accompany the changed notes');
  const r = rig('lofi', 4); r.render(3); r.M.set('mode', 'lydian');
  assert.equal(r.M.state().mode, 'lydian');
  r.render(12); assert.ok(r.M.clock(r.c.currentTime), 'a new mode recomposes the song without stopping it');
});

test('every library progression parses in its mode; chord scales have seven rising degrees; voicings stay in range', () => {
  const { AK } = rig(), G = AK.MGen;
  for (const mode of Object.keys(G.MODES)) for (const role of ['A', 'B', 'C']) for (let seed = 0; seed < 60; seed++) {
    const r = AK.U.rng(seed);
    let prev = null;
    for (const e of G.progression(r, mode, role, [['triad', 1], ['seven', 1], ['nine', 1], ['add9', 1], ['sus2', 1], ['sus4', 1], ['six', 1]])) {
      for (const ch of Array.isArray(e) ? e : [e]) {
        assert.equal(ch.scale.length, 7, ch.sym);
        for (let i = 1; i < 7; i++) assert.ok(ch.scale[i] > ch.scale[i - 1] && ch.scale[i] < 12, `${mode} ${ch.sym}: ${ch.scale}`);
        for (const t of ch.tones) assert.equal(ch.scale[t.l], (ch.root + t.semi) % 12, `${mode} ${ch.sym}: a chord tone is in its scale`);
        prev = G.voice(G.chordMidis(60, ch), prev, 53, 77, seed % 2 === 0);
        assert.ok(prev.length >= 3 && prev.length <= 4 && prev.every(n => n >= 53 && n <= 77), `${mode} ${ch.sym}: ${prev}`);
      }
    }
  }
  // a major dominant in a minor key raises the seventh degree for the melody
  assert.deepEqual(Array.from(G.chord('V', 'aeolian').scale), [0, 2, 3, 5, 7, 8, 11]);
  assert.deepEqual(Array.from(G.chord('IV', 'aeolian').scale), [0, 2, 3, 5, 7, 9, 10]);
  assert.equal(G.chordName(G.chord('bVI', 'aeolian'), 9), 'F');
  assert.equal(G.chordName(G.color(G.chord('ii', 'ionian'), 'seven'), 0), 'Dm7');
});

test('invalid controls cannot stop the scheduler; reinitialization has one timer', () => {
  const q = rig();
  q.M.set('bpm', -1); assert.equal(q.M.state().bpm, 60);
  q.M.set('bpm', Infinity); q.M.setIntensity(NaN); q.M.set('mode', 'invalid');
  q.M.init(q.c); assert.equal(q.timers.size, 1);
  q.render(3); assert.ok(q.calls.length > 0);
  for (const part of ['chords', 'drums', 'bass', 'arp', 'pad', 'melody']) q.M.regen(part);
  q.render(9); assert.ok(q.M.clock(q.c.currentTime), 'regenerating material keeps the song going');
});
