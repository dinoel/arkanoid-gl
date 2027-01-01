'use strict';
// node --test tests/wires.test.cjs — провода от ламп и ключей к механизмам (wires.js) на всех головоломках кампании
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game } = require('./headless.cjs');

const AK = game(5), G = AK.G, quiet = { sfx() {}, pan: () => 0, sparks() {} };
// Все уровни-головоломки и этажи башни: each(имя)
function levels(each) {
  AK.Levels.forEach((lv, i) => {
    const floors = lv.floors ? lv.floors.map((_, j) => j) : [null];
    for (const j of floors) {
      AK.Tower.from = j == null ? null : { floor: j, gems: [] };
      G.newGame(3, false, AK.Puzzle.levelOf(i), 'puzzle', i);
      each(j == null ? lv.title : `${lv.title}, этаж ${j + 1}`);
    }
  });
  AK.Tower.from = null;
}
const wait = secs => { const out = []; for (let i = 0; i < secs * 60; i++) out.push(...AK.Wires.step(G, 1 / 60)); return out; };

test('у каждой лампы и ключа, которые чем-то управляют, есть провод до всех их механизмов', () => {
  let nets = 0;
  levels(name => {
    const pz = G.puzzle, code = !!pz.code, alive = G.bricks.filter(k => k.alive && k.pz);
    for (const door of alive.filter(k => k.kind === 'door' && !(k.pz.open && k.ghost && !k.pz.group))) for (const g of door.pz.needs || [door.pz.group]) {
      if (!g || !(code || alive.some(k => k.pz.fires === g))) continue;
      const net = AK.Wires.net(G, g);
      assert.ok(net, `${name}: группа ${g} без провода`);
      assert.ok(net.ends.some(e => e.k === door && e.node != null), `${name}: дверь (${door.x | 0}, ${door.y | 0}) не подключена к ${g}`);
    }
    for (const net of pz.wires || []) {
      nets++;
      for (const k of alive) if (k.pz.fires === net.g && k.pz.bell == null && k.pz.sky == null) assert.ok(net.src.some(e => e.k === k), `${name}: лампа (${k.x | 0}, ${k.y | 0}) не подключена к ${net.g}`);
      for (const p of pz.portals) if (p.group === net.g) assert.ok(net.ends.some(e => !e.src && e.node != null && Math.hypot(e.x - p.x, e.y - p.y) < p.r + 30), `${name}: портал без провода`);
      for (const d of net.src.keys()) for (const r of net.runs) assert.ok(Math.max(...r.D[d]) < 5000, `${name}: от лампы ${d} сигнал доходит не всюду`);
    }
  });
  assert.ok(nets > 12, 'сетей ' + nets); // у механизмов, которые мяч двигает сам (shove.js), проводов нет
});

test('провода идут по стене: только вдоль и поперёк, не выходят за поле и не ложатся друг на друга', () => {
  levels(name => {
    const used = new Map();
    for (const net of G.puzzle.wires || []) for (const r of net.runs) {
      let skew = 0, corners = 0;
      for (let i = 1; i < r.n; i++) {
        const dx = r.X[i] - r.X[i - 1], dy = r.Y[i] - r.Y[i - 1];
        if (Math.abs(dx) > 0.01 && Math.abs(dy) > 0.01) { skew += Math.hypot(dx, dy); corners++; } else {
          // занятые клетки по 4 px: два разных провода рядом в одну сторону не ведём
          const n = Math.ceil(Math.hypot(dx, dy) / 4), way = Math.abs(dx) > 0.01 ? 'x' : 'y';
          for (let j = 0; j < n; j++) {
            const at = `${way}${Math.round((r.X[i - 1] + dx * j / n) / 4)} ${Math.round((r.Y[i - 1] + dy * j / n) / 4)}`;
            assert.ok(!used.has(at) || used.get(at) === net.g, `${name}: провода ${used.get(at)} и ${net.g} слились у (${r.X[i] | 0}, ${r.Y[i] | 0})`);
            used.set(at, net.g);
          }
        }
        assert.ok(r.X[i] > 14 && r.X[i] < 706 && r.Y[i] > 70 && r.Y[i] < 860, `${name}: провод за полем`);
      }
      assert.ok(skew <= corners * 8, `${name}: наискосок только на скруглённых углах`);
    }
  });
});

test('сигнал: лампа горит сразу, механизм срабатывает, когда сигнал добежал; быстрый второй удар не теряется', () => {
  G.newGame(3, false, AK.Puzzle.levelOf(AK.Levels.findIndex(l => l.focus?.id === 'tides')));
  const net = AK.Wires.net(G, 'a'), lamp = net.src[0].k, door = net.ends.find(e => !e.src).k, was = AK.Puzzle.doorOpen(G, door);
  AK.Puzzle.toggle(G, 'a', lamp, quiet);
  assert.ok(AK.Puzzle.flipped(G, 'a') && !AK.Puzzle.live(G, 'a'));
  assert.equal(AK.Puzzle.doorOpen(G, door), was);
  const secs = AK.Wires.secs(net);
  assert.ok(secs >= 0.3 && secs <= 0.5, `сигнал бежит ${secs} с`);
  AK.Puzzle.toggle(G, 'a', lamp, quiet); // второй удар, пока первый в пути: первый срабатывает тут же
  assert.ok(!AK.Puzzle.flipped(G, 'a') && AK.Puzzle.live(G, 'a'));
  assert.deepEqual(wait(1), ['a']);
});
