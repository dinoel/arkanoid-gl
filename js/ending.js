// Конец игры. Последний мяч уходит мимо ракетки в замедлении. Потом поле остаётся на экране: кирпичи и босс застыли, вода,
// рыбки и осколки живут, а путь мяча и место, где он упал в воду, подсвечены. Надписи и кнопки — в main.js (AK.UI.gameOver),
// они поверх, на полупрозрачном слое.
// G.end = { why: 'ball' — упал последний мяч, 'crush' — кирпич раздавил ракетку, 'lance' и 'rider' — в неё попали (cavalry.js), 'win' — головоломка решена;
//   t — сколько прошло, с экрана; from — ход времени в этот миг; x — где упал; way — путь мяча; record — рекорд корабля; shown — надписи уже на экране }
(AK => {
  const { clamp, smooth } = AK.U, End = AK.End = {};
  const LEAD = 0.1;          // за сколько до ракетки, с игры, видно, что мяча уже не поймать
  const FAR = 30;            // и на сколько он пройдёт мимо её края, px: ближе — ещё поймает
  const GAP = 13, LONG = 46; // путь: точка через столько px, столько точек
  End.HOLD = 0.95;           // сколько поле видно без надписей, с экрана
  const DRY = 64, WET = 195; // с какой скоростью, px/с с экрана, последний мяч падает до ракетки и ниже, — быстрый он или медленный

  // Где вода (без неё — низ поля)
  const level = (G, x) => (AK.Water.on ? Math.min(AK.Water.shoreAt(x), G.H - 8) : G.H - 14);

  // Уйдёт ли мяч мимо ракетки
  function missed(G, b) {
    if (b.stuck || b.grip || b.bub || b.rise || b.vy <= 0) return false;
    const p = G.paddle, t = (p.y - p.r - b.r - b.y) / b.vy;
    if (t > LEAD) return false;
    let x = b.x + b.vx * Math.max(t, 0);
    if (x < G.L + b.r) x = 2 * (G.L + b.r) - x; else if (x > G.R - b.r) x = 2 * (G.R - b.r) - x;
    const by = Math.abs(x - p.x) - p.hw - p.r - b.r;
    return t > 0 ? by > FAR + Math.abs(p.vx) * t : by > 0 || b.y > p.y;
  }
  // Вот-вот упадёт последний мяч последней жизни
  End.near = G => !G.demo && G.lives === 1 && G.state === 'play' && G.balls.length > 0 && G.balls.every(b => missed(G, b)) && !AK.Tower.spare(G);

  // Ход времени, пока он падает
  End.floor = G => {
    const b = G.balls.reduce((a, q) => (q.y < a.y ? q : a));
    return clamp((b.y < G.paddle.y ? DRY : WET) / b.vy, 0.1, 0.7);
  };

  // Последняя жизнь: запоминать, где летал мяч
  End.track = G => {
    if (G.demo || G.lives !== 1) return;
    for (const b of G.balls) {
      const w = b.way || (b.way = []), n = w.length;
      if (b.stuck) { w.length = 0; continue; }
      if (n && Math.hypot(b.x - w[n - 2], b.y - w[n - 1]) < GAP) continue;
      w.push(b.x, b.y);
      if (n > 2 * LONG) w.splice(0, 2);
    }
  };

  End.begin = (G, why, ball) => {
    // путь — до воды: под ней мяч ещё сносит вбок, а упал он там, где в неё вошёл
    const way = (why === 'ball' && ball?.way) || [];
    let n = way.length;
    while (n && way[n - 1] > level(G, way[n - 2]) - ball.r) n -= 2;
    const dry = n ? n : way.length;
    let x = n < way.length ? way[n] : ball ? ball.x : G.paddle.x;
    x = clamp(x, G.L + 12, G.R - 12);
    return (G.end = { why, t: 0, x, way: way.slice(0, dry), from: G.pace, record: false, shown: false });
  };
  // Где на поле всё кончилось
  End.at = G => [G.end.x, G.end.why === 'ball' ? level(G, G.end.x) : G.paddle.y];
  // Ход времени: сперва ещё замедленный, потом вода и рыбки плывут как обычно
  End.pace = e => e.from + (1 - e.from) * smooth(clamp((e.t - 0.35) / 1.4, 0, 1));

  End.draw = G => {
    const e = G.end;
    if (!e || e.why === 'win') return;
    const R = AK.R, [x, y] = End.at(G), n = e.way.length / 2, on = smooth(clamp(e.t / 0.45, 0, 1));
    R.lit(0);
    // путь мяча загорается к месту, где он упал
    for (let i = 0; i < n; i++) {
      const k = (i + 1) / n, a = clamp(e.t / 0.7 * 1.3 - k, 0, 0.3) / 0.3;
      if (a <= 0) break;
      R.color(1, 0.8 - 0.3 * k, 0.5 - 0.26 * k, (0.1 + 0.75 * k * k) * a, 1); R.disc(e.way[2 * i], e.way[2 * i + 1], 1.6 + 2.6 * k);
    }
    R.color(1, 0.42, 0.2, 0.34 * on * (0.8 + 0.2 * Math.sin(e.t * 3)), 1); R.soft(x, y, 74);
    for (let i = 0; i < 3; i++) { // круги по воде
      const k = (e.t * 0.42 + i / 3) % 1;
      R.color(1, 0.62, 0.36, 0.85 * on * (1 - k) ** 2 * Math.min(1, k * 8), 1); R.ring(x, y, 13 + 62 * k, 0.16 - 0.12 * k);
    }
    R.color(1, 0.93, 0.84, on, 1); R.ring(x, y, 11, 0.24); R.disc(x, y, 3.4);
  };
})(window.AK);
