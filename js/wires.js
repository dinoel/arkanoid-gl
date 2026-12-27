'use strict';
// Провода головоломок: от лампы или ключа к тому, чем они управляют, — чтобы связь было видно, а не приходилось
// угадывать. У каждой группы своя сеть своего цвета: она соединяет все лампы, ключи и бамперы группы со всеми её
// дверями, зеркалами, порталами, моторами и машинами. Прокладывается сама, при старте уровня: тонкая, по стене на
// скобах, повороты только под прямым углом, кирпичи и чужие провода обходит (route — поиск кратчайшего пути по сетке).
// Удар пускает сигнал: он бежит по проводу, и механизм срабатывает, только когда сигнал дошёл (net.due, puzzle.js).
// Навёл луч на лампу — её сеть светится, а на механизмах видно, что будет.
(function (AK) {
  const { U, R, P } = AK, { clamp } = U;
  const CELL = 10, TURN = 5, BEND = 5;      // px: шаг сетки; цена поворота — как у стольких клеток; скругление угла
  const X0 = 26, X1 = 694, Y0 = 84, Y1 = 664; // px: где по стене вообще ходят провода
  const SPEED = 1700, RUN = [0.3, 0.5];     // px/с — так бежит сигнал; с — но не быстрее и не дольше
  const CLIP = 74;                          // px между скобами
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  const Wires = AK.Wires = {};

  // ---------- Что с чем соединять ----------
  // Точки, в которые провод может прийти: любая из них годится
  const cross = (x, y, rx, ry) => [[x, y + ry], [x + rx, y], [x - rx, y], [x, y - ry]];
  function anchors(k) {
    const m = k.motion;
    if (m?.type === 'orbit') return cross(m.cx, m.cy, m.r, m.r);
    if (m?.type === 'track') return cross(m.cx, m.cy, m.hl + m.r, m.r);
    if (m?.type === 'slide') return [[k.bx - Math.abs(m.amp), k.by], [k.bx + Math.abs(m.amp), k.by]]; // ездит по рельсу — питается от него
    if (k.kind === 'door') { // к косяку, а не к середине: открытая дверь исчезает
      const w = -k.local[0], h = -k.local[1];
      return w > h ? [[k.x - w, k.y], [k.x + w, k.y]] : [[k.x, k.y - h], [k.x, k.y + h]];
    }
    return [[k.x, k.y]];
  }
  const MACHINES = { tap: 1, pusher: 1, fan: 1, cannon: 1, maker: 1 };
  function groups(G) {
    const nets = new Map(), pz = G.puzzle, of = g => { if (!nets.has(g)) nets.set(g, { g, ends: [], duo: null }); return nets.get(g); };
    const seen = new Set(); // кольцо лопастей или состав — один механизм
    for (const k of G.bricks) {
      const q = k.pz;
      if (!q) continue;
      if (q.fires) { const n = of(q.fires); n.ends.push({ k, src: true, at: anchors(k) }); n.duo = n.duo || q.duo; }
      const mech = k.kind === 'door' || ((k.kind === 'mirror' || k.kind === 'chute') && q.turn) || MACHINES[k.kind] || (k.motion && !q.fires && !k.gear);
      if (!mech) continue;
      for (const g of q.needs || q.group || '') {
        const m = k.motion, id = m && (m.type === 'orbit' || m.type === 'track') ? `${m.cx} ${m.cy} ${m.r}` : G.bricks.indexOf(k), key = g + id;
        if (!seen.has(key)) { seen.add(key); of(g).ends.push({ k, at: anchors(k) }); }
      }
    }
    for (const p of pz.portals) if (p.group) of(p.group).ends.push({ p, x: p.x, y: p.y, at: cross(p.x, p.y, p.r, p.r) });
    const c = pz.code; // колокола — от доски с нотами, звёзды — от ближней из них
    if (c) of(c.fires).ends.push({ code: true, src: true, at: c.order ? [[c.x, c.y - 27], [c.x - 40, c.y - 27], [c.x + 40, c.y - 27]] : c.lamps.map(k => [k.x, k.y]) });
    return [...nets.values()].filter(n => n.ends.some(e => e.src) && n.ends.some(e => !e.src));
  }

  // ---------- Прокладка ----------
  // Линии сетки: через CELL, а где есть точка подключения — ровно через неё
  function lines(from, till, exact) {
    const must = [...new Set(exact.map(v => clamp(v, from, till)))], out = must.slice();
    for (let v = from; v <= till; v += CELL) if (!must.some(m => Math.abs(m - v) < CELL * 0.6)) out.push(v);
    return Float32Array.from(out).sort();
  }
  function grid(G, nets) {
    const pts = nets.flatMap(n => n.ends.flatMap(e => e.at)), xs = lines(X0, X1, pts.map(p => p[0])), ys = lines(Y0, Y1, pts.map(p => p[1]));
    const w = xs.length, h = ys.length, brick = new Int16Array(w * h).fill(-1), pen = new Float32Array(w * h);
    const over = (x0, y0, x1, y1, f) => { for (let j = 0; j < h; j++) if (ys[j] >= y0 && ys[j] <= y1) for (let i = 0; i < w; i++) if (xs[i] >= x0 && xs[i] <= x1) f(j * w + i, xs[i], ys[j]); };
    G.bricks.forEach((k, n) => {
      if (k.motion || k.gear?.type === 'row') return;
      const q = k.rad + 8;
      over(k.x - q, k.y - q, k.x + q, k.y + q, (at, x, y) => {
        const hit = r => (k.circle ? Math.hypot(x - k.x, y - k.y) < k.circle + r : P.circleVsPoly(x, y, r, k.world, k.orient));
        if (hit(2)) brick[at] = n; else if (hit(7)) pen[at] += 0.7; // вплотную к кирпичу — некрасиво, под ним — не видно
      });
    });
    for (const p of G.puzzle.portals) over(p.x - p.r, p.y - p.r, p.x + p.r, p.y + p.r, (at, x, y) => { if (Math.hypot(x - p.x, y - p.y) < p.r - 1) pen[at] += 7; });
    const c = G.puzzle.code;
    if (c?.order) { const q = 19 * c.order.length + 10; over(c.x - q, c.y - 26, c.x + q, c.y + 32, at => { pen[at] += 7; }); }
    const near = (a, v) => { let b = 0; for (let i = 1; i < a.length; i++) if (Math.abs(a[i] - v) < Math.abs(a[b] - v)) b = i; return b; };
    return { xs, ys, w, h, brick, pen, busy: new Int8Array(w * h * 2).fill(-1), taken: new Int8Array(w * h).fill(-1), node: ([x, y]) => near(ys, y) * w + near(xs, x) };
  }
  // Кратчайший путь из узлов from (уже проложенная сеть) в любой из узлов till: A*, состояние — узел и откуда пришли.
  // Очередь — двоичная куча в двух массивах, чтобы на телефоне уровень не задумывался на старте
  let dist = null, prev = null, HK = new Float64Array(1 << 15), HV = new Int32Array(1 << 15), hn = 0;
  function push(k, v) {
    if (hn === HK.length) { const a = HK, b = HV; HK = new Float64Array(hn * 2); HK.set(a); HV = new Int32Array(hn * 2); HV.set(b); }
    let i = hn++;
    while (i) { const p = (i - 1) >> 1; if (HK[p] <= k) break; HK[i] = HK[p]; HV[i] = HV[p]; i = p; }
    HK[i] = k; HV[i] = v;
  }
  function pop() {
    const top = HV[0], k = HK[--hn], v = HV[hn];
    let i = 0;
    for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && HK[c + 1] < HK[c]) c++; if (HK[c] >= k) break; HK[i] = HK[c]; HV[i] = HV[c]; i = c; }
    HK[i] = k; HV[i] = v;
    return top;
  }
  function route(q, from, till, own, id) {
    const { w, h, xs, ys, brick, pen, busy, taken } = q, size = w * h * 4;
    if (!dist || dist.length < size) { dist = new Float64Array(size); prev = new Int32Array(size); }
    dist.fill(1e9); prev.fill(-1); hn = 0;
    const gx = till.map(a => xs[a % w]), gy = till.map(a => ys[(a / w) | 0]);
    const left = (x, y) => { let d = 1e9; for (let i = 0; i < gx.length; i++) d = Math.min(d, Math.abs(x - gx[i]) + Math.abs(y - gy[i])); return d / CELL; };
    for (const at of from) for (let d = 0; d < 4; d++) { dist[at * 4 + d] = 0; push(left(xs[at % w], ys[(at / w) | 0]), at * 4 + d); }
    while (hn) {
      const f = HK[0], s = pop(), at = s >> 2, d = s & 3, i = at % w, j = (at / w) | 0, c = dist[s];
      if (f > c + left(xs[i], ys[j]) + 1e-6) continue;
      if (till.includes(at)) { const path = [at]; for (let p = s; (p = prev[p]) >= 0;) if (p >> 2 !== path[path.length - 1]) path.push(p >> 2); path.reverse(); path.cost = c; return path; }
      for (let e = 0; e < 4; e++) {
        if (e === (d + 2) % 4 && prev[s] >= 0) continue;
        const u = i + DX[e], v = j + DY[e];
        if (u < 0 || v < 0 || u >= w || v >= h) continue;
        const to = v * w + u, len = (Math.abs(xs[u] - xs[i]) + Math.abs(ys[v] - ys[j])) / CELL, edge = Math.min(at, to) * 2 + (e & 1);
        let cost = len * (1.12 - 0.12 * Math.min(1, Math.abs(xs[u] - 360) / 344) + pen[to]) + (e !== d && prev[s] >= 0 ? TURN : 0); // ближе к стенам поля — чуть охотнее
        if (brick[to] >= 0 && !own.has(brick[to])) cost += 7 * len;
        if (busy[edge] >= 0 && busy[edge] !== id) cost += 60; else if (taken[to] >= 0 && taken[to] !== id) cost += 3; // вдоль чужого — нельзя, поперёк — можно
        const n = to * 4 + e;
        if (c + cost < dist[n] - 1e-9) { dist[n] = c + cost; prev[n] = s; push(c + cost + left(xs[u], ys[v]), n); }
      }
    }
    return null;
  }
  // Сеть группы: растёт от конца root, каждый раз — к ближайшему неподключённому
  function grow(q, net, own, id, root) {
    const rest = net.ends.filter(e => e !== root), paths = [], { xs, ys, w } = q;
    let tree = root.nodes.slice(), sum = 0;
    const far = e => { let d = 1e9; for (const a of e.nodes) for (const b of tree) d = Math.min(d, Math.abs(xs[a % w] - xs[b % w]) + Math.abs(ys[(a / w) | 0] - ys[(b / w) | 0])); return d; };
    while (rest.length) {
      let e = null, near = 1e9;
      for (const o of rest) { const d = far(o); if (d < near) { near = d; e = o; } }
      rest.splice(rest.indexOf(e), 1);
      const path = route(q, tree, e.nodes, own, id);
      if (!path) continue;
      if (!paths.length) tree = [];
      tree.push(...path); sum += path.cost;
      paths.push({ path, end: e });
    }
    return { root, paths, sum };
  }
  function weave(G, q, net, id) {
    const links = new Map(), link = (a, b, l) => { if (!links.has(a)) links.set(a, []); links.get(a).push([b, l]); };
    const own = new Set(net.ends.filter(e => e.k && e.k.kind !== 'door' && !e.k.motion).map(e => G.bricks.indexOf(e.k)));
    for (const e of net.ends) e.nodes = e.at.map(q.node);
    // небольшую сеть пробуем растить от каждого конца: где-то развилка выйдет короче. Ключ — всегда на своей ветке
    const roots = net.ends.filter(e => !e.src || (e.k && e.k.kind !== 'key'));
    let best = null;
    for (const root of net.ends.length > 4 ? roots.slice(0, 1) : roots) { const t = grow(q, net, own, id, root); if (!best || t.sum < best.sum - 0.01) best = t; }
    const { root, paths } = best;
    if (paths.length) root.node = paths[0].path[0];
    for (const { path, end } of paths) {
      end.node = path[path.length - 1];
      for (let i = 0; i < path.length; i++) {
        const a = path[i], b = path[i + 1];
        q.taken[a] = id;
        if (b == null) break;
        const l = Math.abs(q.xs[a % q.w] - q.xs[b % q.w]) + Math.abs(q.ys[(a / q.w) | 0] - q.ys[(b / q.w) | 0]);
        q.busy[Math.min(a, b) * 2 + (Math.abs(a - b) === 1 ? 0 : 1)] = id;
        link(a, b, l); link(b, a, l);
      }
    }
    // сколько сигналу бежать до каждого узла от каждой лампы
    const reach = from => { const d = new Map([[from, 0]]), todo = [from]; for (const a of todo) for (const [b, l] of links.get(a) || []) if (!d.has(b)) { d.set(b, d.get(a) + l); todo.push(b); } return d; };
    const src = net.ends.filter(e => e.src && e.node != null), far = src.map(e => reach(e.node));
    const max = far.map(d => Math.max(...net.ends.filter(e => !e.src && e.node != null).map(e => d.get(e.node) || 0), 1));
    net.runs = paths.map(({ path, end }) => thread(q, path, far, end));
    net.joints = [...links].filter(([, v]) => v.length > 2).map(([a]) => [q.xs[a % q.w], q.ys[(a / q.w) | 0]]);
    for (const e of net.ends) if (e.node != null) { e.x = q.xs[e.node % q.w]; e.y = q.ys[(e.node / q.w) | 0]; }
    return Object.assign(net, { src, max, from: 0, on: 0, due: -1, front: -1, was: 0, col: null });
  }
  // Кусок сети точками: X, Y — ось, D[i] — сколько до точки бежать от лампы i, clips — скобы [x, y, вдоль чего провод]
  function thread(q, path, far, end) {
    const px = a => q.xs[a % q.w], py = a => q.ys[(a / q.w) | 0], X = [], Y = [], at = [], clips = [];
    const put = (x, y, a) => { X.push(x); Y.push(y); at.push(a); };
    let run = 0;
    path.forEach((a, i) => {
      const x = px(a), y = py(a), b = path[i - 1], c = path[i + 1];
      if (b != null) { run += Math.abs(x - px(b)) + Math.abs(y - py(b)); }
      if (b == null || c == null) { put(x, y, a); return; }
      const ux = Math.sign(x - px(b)), uy = Math.sign(y - py(b)), vx = Math.sign(px(c) - x), vy = Math.sign(py(c) - y);
      if (ux === vx && uy === vy) {
        put(x, y, a);
        if (run > CLIP * (clips.length + 0.5)) clips.push([x, y, ux, uy]);
      } else for (const f of [0, 0.5, 1.07, Math.PI / 2]) put(x - ux * BEND * (1 - Math.sin(f)) + vx * BEND * (1 - Math.cos(f)), y - uy * BEND * (1 - Math.sin(f)) + vy * BEND * (1 - Math.cos(f)), a);
    });
    const F = v => Float32Array.from(v);
    return { n: X.length, X: F(X), Y: F(Y), SX: F(X.map(x => x + 1.5)), SY: F(Y.map(y => y + 3)), D: far.map(d => F(at.map(a => d.get(a) ?? 1e6))), clips, end };
  }
  Wires.lay = G => {
    const nets = groups(G);
    if (!nets.length) return null;
    const q = grid(G, nets);
    // короткие — первыми: длинным проще их обойти
    const size = n => { const x = n.ends.map(e => e.at[0][0]), y = n.ends.map(e => e.at[0][1]); return Math.max(...x) - Math.min(...x) + Math.max(...y) - Math.min(...y); };
    nets.sort((a, b) => size(a) - size(b)).forEach((n, i) => weave(G, q, n, i));
    return nets.filter(n => n.src.length && n.runs.length);
  };

  // ---------- Сигнал ----------
  const netOf = Wires.net = (G, g) => G.puzzle.wires?.find(n => n.g === g);
  // Пускает сигнал группы g от from; part — ключ разбит, но не последний: добежит только до общего провода
  Wires.fire = (G, g, from, part) => {
    const n = netOf(G, g);
    if (!n) return false;
    n.from = Math.max(0, n.src.findIndex(e => e.k === from || (e.code && !part && from?.pz?.fires !== g)));
    n.was = n.on; n.front = 0; n.part = !!part;
    if (!part) n.due = Wires.secs(n);
    return true;
  };
  Wires.secs = n => clamp(n.max[n.from] / SPEED, ...RUN);
  // Время идёт; возвращает группы, до чьих механизмов сигнал дошёл
  Wires.step = (G, dt) => {
    const out = [];
    for (const n of G.puzzle.wires) {
      if (n.front >= 0 && (n.front += n.max[n.from] / Wires.secs(n) * dt) > n.max[n.from] + 90) n.front = -1;
      if (n.due > 0 && (n.due -= dt) <= 0) { n.due = -1; out.push(n.g); }
      if (n.due < 0) n.on += ((AK.Puzzle.flipped(G, n.g) ? 1 : 0) - n.on) * (1 - Math.exp(-dt * 9));
    }
    return out;
  };

  // ---------- Рисунок ----------
  const MAX = 256, A = new Float32Array(MAX), ONE = new Float32Array(MAX).fill(1), W = new Float32Array(MAX), GX = new Float32Array(12), GY = new Float32Array(12);
  function spark(x, y, col, size, a) {
    R.color(...col, 0.6 * a, 1); R.soft(x, y, size);
    R.color(1, 1, 1, 0.9 * a, 1); R.soft(x, y, size * 0.45);
  }
  // Огоньки там, где через кусок сети проходит отметка f
  function sparks(r, D, f, col, size, a) {
    for (let i = 1; i < r.n; i++) {
      const p = D[i - 1], q = D[i];
      if (p < f === q < f || Math.abs(q - p) > 60) continue;
      const e = (f - p) / (q - p);
      spark(r.X[i - 1] + (r.X[i] - r.X[i - 1]) * e, r.Y[i - 1] + (r.Y[i] - r.Y[i - 1]) * e, col, size, a);
    }
  }
  const broken = e => e.k?.kind === 'key' && !e.k.alive;
  Wires.draw = (G, nets, t) => {
    const aim = G.focus?.aim?.target, { GROUP, flipped } = AK.Puzzle;
    R.lit(0);
    for (const net of nets) {
      const flip = flipped(G, net.g), col = GROUP[net.duo ? net.duo[flip ? 0 : 1] : net.g], src = aim ? net.src.findIndex(e => e.k === aim) : -1;
      const hot = src >= 0 && !broken(net.src[src]) ? 0.75 + 0.25 * Math.sin(t * 9) : 0, on = net.duo ? 0.4 : net.on, f = net.front;
      const code = G.puzzle.code, share = code && code.fires === net.g ? code.step / (code.order || code.lamps).length : 0;
      for (const r of net.runs) {
        const n = r.n, D = r.D[net.from], done = broken(r.end) ? 0.8 : 0.5 * share, live = Math.max(on, done);
        W.fill(3.6, 0, n); R.color(0, 0, 0.02, 0.55); R.ribbon(r.SX, r.SY, W, ONE, n); // тень: провод лежит на самой стене
        R.color(0.02, 0.03, 0.06, 1); R.thread(r.X, r.Y, ONE, 0, 1, n, 4.8);
        R.color(col[0] * 0.42 + 0.05, col[1] * 0.42 + 0.06, col[2] * 0.42 + 0.08, 1); R.thread(r.X, r.Y, ONE, 0, 1, n, 3);
        // жила: тусклая, пока лампа не горит; за сигналом загорается или гаснет
        for (let i = 0; i < n; i++) {
          let v = live;
          if (net.due > 0) v = D[i] < f ? (flip ? 1 : done) : Math.max(net.was, done);
          if (f >= 0 && D[i] < f && D[i] > f - 90 && !(net.part && r.end !== net.src[net.from])) v = 1;
          A[i] = Math.max(0.35 + 0.65 * v, hot);
        }
        R.color(...col, 0.95, 0.6); R.thread(r.X, r.Y, A, 0, 1, n, 1.7);
        const glow = Math.max(live, hot);
        if (glow > 0.02) { W.fill(8, 0, n); R.color(...col, 0.4 * glow, 1); R.ribbon(r.X, r.Y, W, ONE, n); }
        for (const [x, y, ux, uy] of r.clips) { // скобы
          R.color(0.02, 0.02, 0.03, 0.8); R.line(x - uy * 5.4 + 0.6, y + ux * 5.4 + 1, x + uy * 5.4 + 0.6, y - ux * 5.4 + 1, 4.4);
          R.color(0.62, 0.47, 0.27, 1); R.line(x - uy * 5, y + ux * 5, x + uy * 5, y - ux * 5, 2.8);
          R.color(0.95, 0.8, 0.52, 1); R.disc(x - uy * 5, y + ux * 5, 1.5); R.disc(x + uy * 5, y - ux * 5, 1.5);
        }
      }
      // коробки: где провод расходится и где входит в лампу или механизм
      for (const [x, y] of net.joints) { R.color(0.05, 0.07, 0.12, 1); R.disc(x, y, 5.6); R.color(0.62, 0.47, 0.27, 1); R.ring(x, y, 5.4, 0.3); R.color(...col, 0.5 + 0.5 * on, 1); R.disc(x, y, 2.4); }
      for (const e of net.ends) if (e.node != null) { R.color(0.05, 0.07, 0.12, 1); R.disc(e.x, e.y, 5.4); R.color(...col, 0.5 + 0.5 * Math.max(on, broken(e) ? 1 : 0), 1); R.disc(e.x, e.y, 2.6); }
      // бегущие огоньки: сигнал — яркий; иногда — тихий, показать, куда ведёт провод
      if (f >= 0) { for (const r of net.runs) if (!net.part || r.end === net.src[net.from]) for (let j = 0; j < 5; j++) sparks(r, r.D[net.from], f - j * 18, col, j ? 15 - 2 * j : 28, j ? 0.6 - 0.1 * j : 1); }
      else {
        const s = hot ? src : 0, D = hot ? 90 : net.max[s] + 260, q = (t * (hot ? 420 : 150)) % D;
        for (const r of net.runs) for (let z = q; z < net.max[s]; z += D) sparks(r, r.D[s], z, col, 10, hot ? 0.9 : 0.65);
      }
      if (hot) for (const e of net.ends) if (!e.src) ghost(G, e, col, hot);
    }
  };
  // Что сделает лампа, на которую навёлся луч: зеркало — призраком на новом месте, остальное светится
  function ghost(G, e, col, hot) {
    const k = e.k, line = (x, y, a, h) => {
      const c = Math.cos(a), s = Math.sin(a), n = 12;
      for (let i = 0; i < n; i++) { const u = (i / (n - 1) - 0.5) * 2 * h; GX[i] = x + u * c; GY[i] = y + u * s; W[i] = 13; A[i] = 1; }
      R.color(...col, 0.5 * hot, 1); R.ribbon(GX, GY, W, A, n);
      R.color(1, 1, 1, 0.55 * hot, 1); R.thread(GX, GY, ONE, 0, 1, n, 2.4);
    };
    if (k?.pz.turn && !k.gear) { const h = -k.local[0]; line(k.x, k.y, AK.Puzzle.angleOf(k, !(Math.abs(k.ang - k.bang) > 0.01)), h); R.color(...col, 0.3 * hot, 1); R.soft(k.x, k.y, h * 1.5); }
    else if (k?.kind === 'door') { const w = -k.local[0], h = -k.local[1]; line(k.x, k.y, w > h ? 0 : Math.PI / 2, Math.max(w, h)); }
    else { const p = e.p || k, m = k?.motion, x = m?.cx ?? p.x, y = m?.cy ?? p.y; R.color(...col, 0.35 * hot, 1); R.soft(x, y, (m?.r || p.r || 36) * 1.7); }
  }
})(window.AK);
