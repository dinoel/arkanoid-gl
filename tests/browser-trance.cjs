'use strict';
// node tests/browser-trance.cjs [sound | body | seas | game] — музыка морей (trance/): как она сведена, что слышно в каждой части
// уровня, все десять треков, и живая игра с первого уровня до гибели босса и второго моря.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const withBrowser = require('./browser-launch.cjs');
const only = process.argv[2];

// ---------- Без звуковой карты: те же события, что шлёт игра ----------
const serve = (t, on) => [t, 'see', { serve: on }];
const SCENES = [
  ['level 1', { sec: 32, stage: 1, plot: [serve(0, true), serve(3, false), [14, 'event', 'lose'], serve(14.05, true), serve(17, false), [23, 'event', 'clear'], [28, 'scene', ['sea1', { stage: 2 }]], serve(28.05, true), serve(30, false)] },
    ['intro dry', 'intro', 'intro dry', 'intro', 'break (card)', 'groove dry', 'groove']],
  ['level 3', { sec: 26, stage: 3, plot: [serve(0, true), serve(2, false), [6, 'see', { goal: 3 }], [23, 'event', 'clear']] },
    ['break', 'build', 'groove', 'break (card)']],
  ['boss', { sec: 40, name: 'boss1', x: 0.8, plot: [serve(0, true), [2.4, 'see', { act: 1 }], serve(5, false), [9, 'see', { bare: true }], [13, 'see', { bare: false, act: 2 }], [20, 'see', { bare: true }], [23, 'see', { act: 3, bare: false }], [30, 'event', 'bossdie'], [33, 'event', 'clear']] },
    ['build', 'drop', 'build', 'drop', 'build', 'peak', 'break']],
];
// Колыбельная «Инкубатора»: части идут за органами, сорванное сердце обрывает удар, дроп приходится на рёв, а корабль умирает сам
const BODY = [
  ['ship', { sec: 70, name: 'hive', plot: [serve(0, true), serve(3, false), [8, 'see', { fear: 0.8 }], [12, 'event', 'lose'], serve(12.05, true), serve(14.5, false), [20, 'see', { organ: 'brood' }], [30, 'see', { organ: 'lungs' }], [40, 'see', { organ: 'heart', heart: true }], [50, 'see', { organ: 'nerve', heart: false }], [60, 'see', { organ: 'hold' }]] },
    ['skin dry', 'skin', 'skin dry', 'skin', 'brood', 'lungs', 'heart', 'gasp', 'nerve', 'hold']],
  ['bridge', { sec: 62, name: 'hive', boss: true, x: 0.8, plot: [serve(0, true), [2.4, 'see', { act: 1 }], serve(5, false), [10, 'see', { bare: true }], [15, 'see', { bare: false, act: 2 }], [22, 'see', { bare: true }], [26, 'see', { act: 3, bare: false }], [36, 'event', 'bossdie'], [38, 'event', 'clear']] },
    ['hold', 'fight', 'hold', 'rage', 'hold', 'panic', 'death']],
];
const body = () => withBrowser('trance-body', '/tests/audio-render.html', async ({ evaluate, ready, out }) => {
  await ready('/tests/audio-render.html');
  await listen(BODY, evaluate, out);
  // в бою громче, чем на коже, и всё вровень с морем
  const loud = {};
  for (const [name, o] of [['skin', { route: [16, 24] }], ['brood', { route: [52, 60] }], ['lungs', { route: [66, 74] }], ['heart', { route: [88, 96] }], ['fight', { route: [146, 154] }], ['sea', { name: 'sea1', stage: 2, route: [90, 104] }]]) { const r = await evaluate(`renderTrance(${JSON.stringify({ sec: 10, name: 'hive', x: 0.6, rate: 32000, from: 1, ...o })})`); loud[name] = r.loud; assert.ok(r.treble < -9.5, name + ' treble ' + r.treble); }
  assert.ok(loud.fight > loud.skin + 2 && Math.abs(loud.fight - loud.sea) < 2 && loud.heart < loud.fight + 1.5, JSON.stringify(loud)); assert.ok(loud.brood > loud.skin - 2 && loud.lungs > loud.skin - 6 && loud.lungs < loud.heart - 2, 'в лёгких тихо, но слышно: ' + JSON.stringify(loud));
  console.log('Body:', JSON.stringify(loud));
});
const sound = () => withBrowser('trance-sound', '/tests/audio-render.html', async ({ evaluate, ready, out }) => {
  await ready('/tests/audio-render.html');
  await listen(SCENES, evaluate, out);
});
async function listen(scenes, evaluate, out) {
  for (const [title, o, want] of scenes) {
    const r = await evaluate(`renderTrance(${JSON.stringify(Object.assign({ wav: true }, o))})`);
    fs.writeFileSync(path.join(out, `trance-${title.replace(' ', '-')}.wav`), Buffer.from(r.wav, 'base64'));
    const said = r.log.map(x => x[1]).filter(s => s !== 'silence'), seen = said.filter((s, i) => s !== said[i - 1]);
    let i = 0;
    for (const s of seen) if (i < want.length && (s === want[i] || (!want[i].includes(' ') && s === want[i] + ' dry'))) i++;
    assert.equal(i, want.length, `${title}: expected ${want.join(', ')}, heard ${seen.join(', ')}`);
    assert.equal(r.nonfinite, 0, title + ' finite samples');
    assert.ok(r.peak < 0.99 && r.peak > 0.05, `${title} peak ${r.peak}`);
    assert.ok(Math.abs(r.dc) < 0.005, title + ' DC offset');
    assert.ok(r.treble < -9.5, `${title} is too sharp: ${r.treble.toFixed(1)} dB of its loudness is above 2 kHz`); // как у оркестра (browser-smoke.cjs)
    assert.ok(r.late <= 2, `${title}: ${r.late} pieces were not ready in time`);
    assert.ok(r.size < 75e6, `${title} keeps ${(r.size / 1e6).toFixed(0)} MB`);
    console.log('Trance:', title, 'treble', r.treble.toFixed(1), 'loud', r.loud.toFixed(1), 'peak', r.peak.toFixed(2), '|', r.log.map(x => `${x[0]} ${x[1]}`).join(', '));
  }
}

// Все десять треков: вровень по громкости и не острее первого; начало следующего моря готово ещё до конца боя
const seas = () => withBrowser('trance-seas', '/tests/audio-render.html', async ({ evaluate, ready }) => {
  await ready('/tests/audio-render.html');
  const heard = [];
  for (let n = 1; n <= 10; n++) for (const [part, route] of [['groove', [36, 48]], ['drop', [90, 104]]]) {
    const r = await evaluate(`renderTrance(${JSON.stringify({ sec: 6, name: 'sea' + n, stage: 2, x: 0.6, rate: 32000, route, from: 1 })})`), name = await evaluate('AK.Music.state().title');
    assert.ok(r.nonfinite === 0 && r.late === 0 && r.peak < 0.99 && r.treble < -9.5, `${name}, ${part}: ${JSON.stringify([r.nonfinite, r.late, r.peak, r.treble])}`);
    heard.push({ n, name, part, loud: r.loud, treble: r.treble });
  }
  for (const part of ['groove', 'drop']) { const l = heard.filter(h => h.part === part).map(h => h.loud); assert.ok(Math.max(...l) - Math.min(...l) < 1.8, part + ' loudness ' + l.map(x => x.toFixed(1))); }
  assert.equal(new Set(heard.map(h => h.name)).size, 10, 'ten different tracks');
  // второй круг: тот же трек на тон выше и живее
  const key = await evaluate("[AK.Trance.test.plan.key, AK.Trance.test.plan.bpm].join()");
  await evaluate("renderTrance({ sec: 2, name: 'sea10', up: 2 })");
  assert.equal(await evaluate("[(AK.Trance.test.plan.key + 10) % 12, AK.Trance.test.plan.bpm - 4].join()"), key, 'the second lap is a tone higher');
  console.log('Seas:', heard.filter(h => h.part === 'drop').map(h => `${h.name} ${h.loud.toFixed(1)}/${h.treble.toFixed(1)}`).join(', '));
});

// ---------- Живая игра ----------
const game = () => withBrowser('trance-game', '/index.html', async ({ base, tab, evaluate, ready, sleep }) => {
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 760, deviceScaleFactor: 0.5, mobile: true });
  await ready('/index.html');
  await evaluate("localStorage.setItem('brick-tide.coached', 'true'); localStorage.setItem('brick-tide.settings', JSON.stringify({ graphics: 'low', lang: 'en' }))");
  await tab.send('Page.reload'); await sleep(200); await ready('/index.html');
  const until = async (what, code, ms = 20000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(50)) { const v = await evaluate(code); if (v) return v; } throw new Error('waited in vain: ' + what + ' ' + await evaluate('JSON.stringify([AK.Music.state(), AK.Trance?.test.stats(), AK.G.state, AK.G.goal, AK.G.level])')); };
  await until('the engine', 'window.AK && AK.Trance && AK.Trance.test.plan && 1');
  await evaluate(`(() => {
    const G = AK.G, S = window.said = [], M = AK.Music;
    window.lights = {};
    AK.play('classic', { seed: 7, level: 1, score: 0, lives: 6 }); AK.A.init();
    window.hold = true;
    setInterval(() => {
      if (!AK.A.ready) return;
      G.lives = 6; G.dry = 0;
      const b = G.balls.filter(b => !b.stuck).sort((p, q) => q.y - p.y)[0];
      if (b) G.input.x = b.x;
      if (G.state === 'serve' && !hold) G.input.fire = true;
      const s = M.state(), k = s ? [s.piece, s.section, s.calm ? 'card' : AK.Trance.test.stats().dry ? 'dry' : ''].join(' ').trim() : 'none';
      if (S[S.length - 1] !== k) S.push(k);
      const c = M.clock(AK.A.now()); window.clock = c;
    }, 30);
    // в бою с боссом мяч остаётся внизу поля: щиты снимает проверка, а не он
    const update = G.update; G.update = function (dt) { if (G.boss) for (const b of G.balls) if (b.y < G.paddle.y * 0.6) b.vy = Math.abs(b.vy); update.call(G, dt); };
    const lights = M.lights; M.lights = (now, fn) => lights(now, (n, v, m, d) => { window.lights[n] = (window.lights[n] || 0) + 1; fn(n, v, m, d); });
  })()`);
  const now = () => evaluate('AK.Music.state().section + (AK.Trance.test.stats().dry ? " dry" : "")');
  await until('the first bars wait for the ball', "AK.Music.state()?.section === 'intro' && AK.Trance.test.stats().dry");
  await sleep(700);
  await evaluate('lights = {}, hold = false'); await until('the kick comes in', 'lights.kick > 2 && lights.bass !== 0');
  assert.equal(await now(), 'intro');
  // пауза и обратно: играет дальше с начала такта
  await evaluate('AK.A.playing = false'); await sleep(600);
  assert.equal(await evaluate('AK.Music.clock(AK.A.now())'), null, 'pause stops the clock');
  await evaluate('AK.A.playing = true'); await until('it goes on', 'AK.Music.clock(AK.A.now()) && 1');
  for (const [lv, first] of [[1, 'intro'], [2, 'groove'], [3, 'break']]) {
    await until('level ' + lv, `AK.G.level === ${lv} && AK.G.state === 'play'`);
    await until(first, `AK.Music.state().section === '${first}' && !AK.Music.state().calm`);
    if (lv === 3) { await until('few bricks', `(AK.G.bricks.forEach(k => { if (!AK.G.isFixed(k)) k.alive = AK.G.bricks.indexOf(k) < 2; }), AK.G.goal <= 4)`); await until('the build', "AK.Music.state().section === 'build'"); }
    await until('level cleared', `(AK.G.bricks.forEach(k => { if (k.alive && !AK.G.isFixed(k)) AK.G.destroyBrick(k, 0, 0, 0, true); }), AK.G.state === 'clear' || AK.G.level > ${lv})`);
    if (lv < 3) { await until('only the pad', 'AK.Music.state().calm'); }
    await until('the next level', `(document.querySelector('#chart .go, #chartGo')?.click(), AK.G.level === ${lv + 1})`);
  }
  // дроп приходится на рёв босса
  const roar = await until('the roar', 'AK.G.boss?.born && AK.A.ctx.currentTime');
  await until('the drop', "AK.Music.state().section === 'drop'");
  const late = await evaluate('AK.A.ctx.currentTime') - roar;
  assert.ok(late < 0.6, 'the drop comes with the roar, not ' + late.toFixed(2) + ' s later');
  await until('the fight', "AK.G.state === 'play' && AK.G.escort.act === 1");
  const strip = "AK.G.boss.parts.forEach(k => { if (k !== AK.G.boss.core && k.alive && k.kind !== 'steel') AK.G.destroyBrick(k, 0, 0, 0, true); })";
  for (const act of [1, 2, 3]) {
    await until('bare heart ' + act, `(${strip}, AK.G.escort.bare)`);
    await until('the build of act ' + act, "AK.Music.state().section === 'build'");
    if (act < 3) { await until('act ' + (act + 1), `(AK.G.escort.act === ${act} && (AK.G.boss.core.hp = Math.min(AK.G.boss.core.hp, AK.G.boss.least || 1)), AK.G.escort.act === ${act + 1})`); await until('it drops again', `AK.Music.state().section === '${act < 2 ? 'drop' : 'peak'}'`); }
  }
  await evaluate('AK.G.boss.api.destroy(AK.G.boss.core, true)');
  await until('the theme after the fight', "AK.Music.state().section === 'break'", 30000);
  await until('the second sea', "((AK.Voyage.open ? document.querySelector('#giftCards button') : document.querySelector('#chart .go, #chartGo'))?.click(), AK.Music.state()?.piece === 'sea2' && AK.Music.state().title === 'Последний маяк')", 30000);
  await until('its music', "AK.Music.state().section === 'intro' && AK.Music.clock(AK.A.now()) && 1", 1500); // готова заранее, без паузы
  const heard = await evaluate('[said, lights, AK.Trance.late, AK.Trance.test.stats().size]');
  for (const n of ['kick', 'snare', 'hat', 'bass', 'pluck', 'lead', 'stab', 'pad', 'chord', 'crash']) assert.ok(heard[1][n] > 0, 'the light show gets ' + n);
  console.log('Game:', heard[0].join(' → '), '| late', heard[2], '| memory', (heard[3] / 1e6).toFixed(0), 'MB | lights', JSON.stringify(heard[1]));
  // конец игры — своя пьеса оркестра; вторая попытка возвращает транс
  await evaluate("AK.play('classic', { seed: 7, level: 1, score: 0, lives: 6 })");
  await until('the first sea again', "AK.Music.state()?.section === 'intro'");
  await evaluate("AK.Music.event('over')"); await until('the game over piece', "AK.Music.state()?.piece === 'over' && !AK.Music.state().waiting");
  await evaluate('AK.G.tune()'); await until('the trance after the second chance', "AK.Music.state()?.section === 'intro' && AK.Music.clock(AK.A.now())");
  // прыжок в море, трек которого ещё не сочинён: часы и свет молчат, пока он не вступит
  await evaluate("AK.play('classic', { seed: 7, level: 33, score: 0, lives: 6 })");
  assert.equal(await evaluate("AK.Music.lights(AK.A.now(), () => {}); String(AK.Music.clock(AK.A.now()))"), 'null');
  await until('a far sea', "AK.Music.state()?.title === 'Ночное эхо' && AK.Music.clock(AK.A.now()) && 1");
  await evaluate("AK.play('classic', { seed: 7, level: 1, score: 0, lives: 6 })"); await until('back to the first sea', "AK.Music.state()?.title === 'Северное небо' && AK.Music.clock(AK.A.now()) && 1");
  // музыку выключили и включили; вышли в меню — там своя пьеса оркестра
  await evaluate("document.querySelector('#musicState').closest('button').click()"); await sleep(400);
  assert.equal(await evaluate('AK.A.musicOn ? "on" : AK.Music.clock(AK.A.now())'), null, 'the music switch stops it');
  await evaluate("document.querySelector('#musicState').closest('button').click()"); await until('the music is back', "AK.Music.clock(AK.A.now()) && AK.Music.state().section === 'intro'");
  await evaluate("document.querySelector('#toMenu').click()"); await until('the menu piece', "AK.Music.state()?.piece === 'menu'");

  // фоновый поток не запустился — первое море играет оркестр
  await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.Worker = function () { throw new Error("no workers here"); };' });
  await tab.send('Page.reload'); await sleep(200); await ready('/index.html');
  await until('the engine without workers', 'window.AK && AK.Trance && AK.play && 1');
  await evaluate("AK.play('classic', { seed: 7, level: 1, score: 0, lives: 6 }); AK.A.init()");
  await until('the orchestra', "AK.Music.state()?.piece === 'sea1' && AK.Music.state().band?.length");
  assert.deepEqual(tab.events, []);
});

(async () => { for (const [name, run] of Object.entries({ sound, body, seas, game })) if (!only || only === name) await run(); })().then(() => { if (!process.exitCode) console.log('PASS: music of the seas' + (only ? ', ' + only : '')); }, e => { console.error('FAIL:', e); process.exitCode = 1; });
