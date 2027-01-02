'use strict';
// Game logic without a browser for node --test: physics, levels, bosses, water and the game itself; audio and UI
// are stubs. Math.random is seeded, so a run plays out the same every time.
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..');

// R — what to draw with, for those who want pictures without a video card (tools/fish.cjs)
function game(seed = 1, { water = false, R = undefined } = {}) {
  let s = seed >>> 0;
  const math = Object.create(null);
  for (const k of Object.getOwnPropertyNames(Math)) math[k] = Math[k];
  math.random = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const sandbox = { window: {}, console, Math: math };
  vm.createContext(sandbox);
  const load = file => vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', file), 'utf8'), sandbox, { filename: file });
  load('util.js'); load('i18n.js'); load('physics.js'); load('shards.js'); load('blast.js'); load('charge.js'); load('badges.js');
  const AK = sandbox.window.AK;
  if (R) AK.R = R;
  AK.A = { scene() {}, still() {}, muffle() {}, drag() {}, magnet() {}, playing: false };
  AK.UI = { banner() {}, gameOver() {} };
  for (const file of ['rays.js', 'looks.js', 'levelgen.js', 'puzzle.js', 'wires.js', 'echo.js', 'geode-art.js', 'geode.js', 'geode-sea.js', 'geode-tricks.js', 'disco.js', 'disco-works.js', 'disco-guests.js', 'disco-volley.js', 'cavalry.js', 'cavalry-acts.js', 'cavalry-net.js', 'ropes.js', 'focus.js', 'levels.js', 'deals.js', 'shove.js', 'holds.js', 'fleet.js', 'gore.js', 'flesh.js', 'body.js', 'pods.js', 'guns.js', 'mine.js', 'boss.js', 'hunt.js', 'boss-sea.js', 'boss-sky.js', 'mini.js', 'tower.js', 'gear.js', 'fan.js', 'bumper.js', 'seas.js', 'shadows.js', 'lamps.js', 'flow.js', 'ufo.js', 'crew.js', 'water.js', 'seabed.js', 'deep.js', 'shoal.js', 'voyage.js', 'sticky.js', 'splash.js', 'pump.js', 'pals.js', 'events.js', 'escort.js', 'fish.js', 'fish-top.js', 'ending.js', 'game.js']) load(file);
  AK.Water.on = water; // the water sim is most of the cost; off unless the test needs it
  return AK;
}

// Runs the game for secs at 60 fps; each() after every frame, true stops early. Returns whether it stopped.
function frames(G, secs, each) {
  for (let i = 0; i < Math.round(secs * 60); i++) {
    G.update(1 / 60);
    if (each && each()) return true;
  }
  return false;
}

// a level in play: the ball hangs high up and stays there until the test takes it
// (crew — the pair of fish that comes along, null — fish without roles, as on the ships)
function play(level = 2, seed = 5, mode = 'classic', kind = null, crew = undefined) {
  const AK = game(seed, { water: true }), G = AK.G;
  AK.Boss.only = kind; AK.Shoal.only = crew;
  G.newGame(seed, false, level, mode);
  frames(G, G.boss ? 5 : 2);
  G.input.fire = true; frames(G, 1 / 60); G.input.fire = false;
  if (G.state !== 'play') throw new Error('not in play: ' + G.state);
  G.maybeDrop = () => {};
  return { AK, G };
}
// the same against the boss of the given kind
const fight = (kind, seed = 5) => play(4, seed, 'classic', kind);
// parks every ball that the test has not let go (b.free)
function park(G) { G.dry = 0; for (const b of G.balls) if (!b.free) { b.x = 60; b.y = 330; b.vx = 0; b.vy = -1; b.rise = false; } }
// how many times the fish did something
const sum = (G, key) => G.fishes.reduce((n, f) => n + (f[key] || 0), 0);

// Every boss there is; which one meets the player on a boss level depends on the seed, so tests ask for it by kind
const BOSSES = ['serpent', 'jelly', 'manta', 'gorgon', 'angler', 'nautilus', 'galleon', 'colossus', 'phoenix', 'sun'];

module.exports = { game, frames, play, fight, park, sum, BOSSES };
