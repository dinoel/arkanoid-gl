'use strict';
// Какой корабль идёт следующим («Крушение», mine.js): после босса на горизонте два силуэта, и плыть навстречу можно только одному.
// Рисунок на карточке — настоящий чертёж (fleet.js): те же вещи, цепи и пушки, что потом опустятся с неба. За тот, что опаснее,
// и награда больше. Пока окно открыто, игра стоит; закрыл его, не выбрав («Назад» на телефоне, Escape), — плывём к спокойному.
// Разметка — в index.html (#fork).
(function (AK) {
  const { Fleet } = AK, { T } = AK, $ = id => document.getElementById(id), box = $('fork');
  const css = (c, a = 1) => `rgba(${c.map(v => Math.round(255 * Math.min(1, v))).join(',')},${a})`;
  const Fork = AK.Fork = {};
  let then = null, calm = null;
  Object.defineProperty(Fork, 'open', { get: () => box.open });

  // Силуэт: корпус с рубкой, на нём вещи на цепях, под ними пушки
  function draw(cv, o) {
    const K = Fleet.KINDS[o.name], C = AK.LevelGen.cells(), q = Math.min(3, window.devicePixelRatio || 1), W = cv.width = 300 * q / 2, top = 150, all = o.tiers.reduce((h, t) => h + t.h, 0), tall = all + top + 60, k = W / 720, H = cv.height = Math.round(tall * k), g = cv.getContext('2d'), lamp = css(K.lamp);
    g.scale(k, k);
    // корпус: рубка скруглена, по бортам огни
    const hull = g.createLinearGradient(0, 0, 0, tall), tone = K.hull.map((c, i) => c * [0.11, 0.17, 0.27][i]);
    hull.addColorStop(0, css(tone.map(c => c * 1.9))); hull.addColorStop(0.3, css(tone)); hull.addColorStop(1, css(tone.map(c => c * 0.55)));
    g.beginPath(); g.moveTo(14, tall - 18); g.lineTo(14, 120); g.bezierCurveTo(60, 104, 130, 96, 176, 30); g.bezierCurveTo(200, 4, 520, 4, 544, 30); g.bezierCurveTo(590, 96, 660, 104, 706, 120); g.lineTo(706, tall - 18); g.quadraticCurveTo(360, tall + 10, 14, tall - 18); g.closePath();
    g.fillStyle = hull; g.fill(); g.lineWidth = 7; g.strokeStyle = css(K.lamp, 0.75); g.stroke();
    g.fillStyle = lamp; g.shadowColor = lamp; g.shadowBlur = 24 * k * 2; g.beginPath(); g.ellipse(360, 62, 110, 15, 0, 0, 7); g.fill(); g.shadowBlur = 0;
    let y = tall - 52;
    for (const t of o.tiers) {
      y -= t.h;
      const trace = (s, d) => { g.beginPath(); const v = d ? AK.P.inset(s.local, -d) : s.local; for (let i = 0; i < v.length; i += 2) g[i ? 'lineTo' : 'moveTo'](s.x + v[i], y + s.y + v[i + 1]); g.closePath(); };
      for (const p of t.pods) { g.fillStyle = '#05080f'; for (const n of p.list) { trace(t.bricks[n], 7); g.fill(); } g.lineWidth = 7; g.strokeStyle = css(K.metal, 0.9); for (const [x0, y0, x1, y1] of p.hooks) { g.beginPath(); g.moveTo(x0, y + y0); g.lineTo(x1, y + y1); g.stroke(); } }
      for (const s of t.bricks) {
        if (s.beam) continue;
        if (s.gun) { g.fillStyle = '#ff4a32'; g.shadowColor = '#ff4a32'; g.shadowBlur = 20 * k * 2; g.beginPath(); g.arc(s.x, y + s.y, s.circle * 1.25, 0, 7); g.fill(); g.shadowBlur = 0; continue; }
        g.fillStyle = s.food ? '#ffc83a' : css(s.color.map(c => c * 0.95 + 0.03)); trace(s, 0); g.fill();
      }
    }
  }
  // list — варианты (Fleet.fork); done(name)
  Fork.show = (list, done) => {
    then = done; calm = list[0].name;
    $('forkCards').replaceChildren(...list.map(o => {
      const K = Fleet.KINDS[o.name], b = document.createElement('button'), cv = document.createElement('canvas');
      b.type = 'button'; b.style.setProperty('--c', css(K.lamp));
      b.innerHTML = `<b>${T(K.name)}</b><span class="why">${T(K.hint)}</span><span class="guns" role="img" aria-label="${T('Guns: {0}', o.guns)}">${'<i></i>'.repeat(Math.min(12, o.guns))}</span><span class="prize">${o.lives > 1 ? T('+{0} lives', o.lives) : T('+1 life')}${o.gifts ? ' · ' + T('{0} bonuses', o.gifts) : ''}</span>`;
      draw(cv, o); b.prepend(cv);
      b.addEventListener('click', () => pick(o.name));
      return b;
    }));
    AK.R.fleshArt?.(!list.some(o => Fleet.KINDS[o.name].live)); // среди них живой — пусть картинки будут готовы, пока выбирают
    box.showModal(); box.scrollTop = 0;
  };
  function pick(name) { const f = then; then = null; if (box.open) box.close(); document.activeElement?.blur?.(); f?.(name); }
  box.addEventListener('close', () => { if (then) pick(calm); });
})(window.AK);
