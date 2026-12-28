'use strict';
// Карточка перед уровнем «Классики» и коллекция рыбок. Карточка: какое это море, где в нём уровень, что впереди и какие
// две рыбки плывут с игроком; прошлый выбор уже стоит, так что обычно хватает одного нажатия. Появляется, когда выбирать
// есть из чего, — после первого босса. Кто такие рыбки и кого босс держит в плену — shoal.js, окна — в index.html,
// портреты — art/fish.webp (tools/fish.cjs).
(function (AK) {
  const { Shoal, Seas } = AK;
  const $ = id => document.getElementById(id), T = (...a) => AK.T(...a);
  const chart = $('chart'), album = $('album');
  // Что впереди: значок и подпись. Значки машин — те же, что у головоломок с ними
  const AHEAD = {
    explosive: ['fuse', 'Charges'], glass: ['glass', 'Glass'], armor: ['armor', 'Armour'],
    bumper: ['pinball', 'Bumpers'], fan: ['tailwind', 'Fan'], lava: ['foundry', 'Lava'], press: ['safe', 'Press'], maker: ['printers', 'Printer'], cannon: ['battery', 'Cannon'],
    phase: ['ghost', 'Ghost bricks'], regen: ['heart', 'Living bricks'], steel: ['armor', 'Steel'],
    saucer: ['saucer', 'Saucer'], jelly: ['kraken', 'Gold thief'], urchin: ['bomb', 'Bomber'], trilo: ['armor', 'Brick guard'],
    waves: ['waves', 'Two walls'], night: ['eclipse', 'Night'], dark: ['lamp', 'Darkness'],
    bubbles: ['bubbles', 'Bubbles'], squall: ['squall', 'Squall'], chest: ['chest', 'Treasure'], tide: ['tide', 'High tide'], whale: ['whale', 'Whale'],
  };
  const icon = id => `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.8" aria-hidden="true"><use href="#icon-${id}"/></svg>`;
  const face = (role, cls = '') => `<i class="face ${cls}" style="--n:${Shoal.ORDER.indexOf(role)}"></i>`;
  const fresh = new Set(); // спасённые, которых игрок ещё не видел в карточке

  function path(level) {
    const at = Seas.at(level), first = level - at.stage + 1;
    return Array.from({ length: Seas.STAGES }, (_, i) => {
      const boss = i === Seas.STAGES - 1, cls = i + 1 < at.stage ? 'done' : i + 1 === at.stage ? 'now' : '';
      return `<li class="${cls}${boss ? ' boss' : ''}"${cls === 'now' ? ' aria-current="step"' : ''}>${boss ? icon('boss') : `<b>${first + i}</b>`}</li>`;
    }).join('');
  }
  const about = role => {
    const o = Shoal.ROLES[role];
    return `<b>${T(o.name)}</b><span>${T(o.own)}</span><em><i>◆◆◆◆</i> ${T(o.strong)}</em>`;
  };

  function draw(level) {
    const at = Seas.at(level), bs = at.stage === Seas.STAGES, held = bs && !at.lap ? Shoal.captive(at.sea) : null;
    $('chartNo').textContent = T('SEA {0} OF {1}', at.sea, Seas.LIST.length) + (at.lap ? ' · ' + T('lap {0}', at.lap + 1) : '');
    $('chartSea').textContent = T(at.name);
    $('chartPath').innerHTML = path(level);
    $('chartAhead').innerHTML = bs
      ? `<span class="foe">${icon('boss')}${T(AK.Boss.NAMES[at.boss])}</span>` + (held && !Shoal.has(held) ? `<span class="held">${face(held)}${T('holds a fish captive')}</span>` : '')
      : Seas.ahead(level).map(k => `<span>${icon(AHEAD[k][0])}${T(AHEAD[k][1])}</span>`).join('');
    $('chartAsk').textContent = fresh.size ? T('A new fish! Tap it to take it along') : T('Two fish go with you');
    $('chartAsk').classList.toggle('fresh', fresh.size > 0);
    $('chartPair').innerHTML = Shoal.pick.map(r => `<div class="tile" style="--c:${glow(r)}">${face(r)}${about(r)}</div>`).join('');
    const rest = Shoal.ORDER.filter(r => !Shoal.pick.includes(r));
    $('chartSwap').replaceChildren(...rest.map(r => {
      const b = document.createElement('button'), own = Shoal.has(r);
      b.type = 'button'; b.disabled = !own; b.style.setProperty('--c', glow(r));
      b.className = fresh.has(r) ? 'fresh' : '';
      b.innerHTML = face(r, own ? '' : 'dark') + `<b>${own ? T(Shoal.ROLES[r].name) : '?'}</b>` + (fresh.has(r) ? `<u>${T('NEW')}</u>` : '');
      b.setAttribute('aria-label', own ? T('Take {0}', T(Shoal.ROLES[r].name)) : T('Not rescued yet'));
      b.addEventListener('click', () => { Shoal.choose(r); fresh.delete(r); Chart.changed(); draw(level); fit(); $('chartGo').focus({ preventScroll: true }); });
      return b;
    }));
  }
  const glow = r => `rgb(${Shoal.ROLES[r].glow.map(v => Math.round(v * 255)).join()})`;

  // Имя в нижнем ряду — в одну строку на любом шрифте телефона: не влезло — помельче
  function fit() {
    for (const b of $('chartSwap').querySelectorAll('b')) {
      b.style.fontSize = '';
      const k = b.clientWidth / b.scrollWidth;
      if (k < 1) b.style.fontSize = Math.floor(k * 97) / 100 + 'em';
    }
  }
  window.addEventListener('resize', () => { if (chart.open) fit(); });

  let go = null, back = null;
  function close() {
    if (chart.contains(document.activeElement)) document.activeElement.blur(); // фокус на скрытой кнопке съел бы первый пробел
    chart.close(); fresh.clear();
  }
  const Chart = AK.Chart = {
    changed() {},                                       // выбор поменялся (main.js — сохранить)
    needed: () => Shoal.only === undefined && Shoal.have.length > Shoal.PAIR,
    get open() { return chart.open; },
    meet(role) { fresh.add(role); },
    // then — «Играть»; menu — «В меню» и Escape
    show(level, then, menu) {
      go = then; back = menu;
      draw(level);
      chart.showModal();
      fit();
      $('chartGo').focus({ preventScroll: true });
    },
    play() { const f = go; if (!chart.open) return; close(); f(); },
    album() {
      $('albumCount').textContent = `${Shoal.have.length}/${Shoal.ORDER.length}`;
      $('albumList').innerHTML = Shoal.ORDER.map(r => {
        const own = Shoal.has(r), sea = Shoal.ORDER.indexOf(r) - 1;
        return `<li class="${own ? '' : 'far'}" style="--c:${glow(r)}">${face(r, own ? '' : 'dark')}<div>${own ? about(r)
          : `<b>???</b><span>${T('Held captive by {0}, sea {1}', T(AK.Boss.NAMES[Seas.LIST[sea - 1].boss]), sea)}</span>`}</div></li>`;
      }).join('');
      album.showModal();
      album.scrollTop = 0;
    },
  };
  $('chartGo').addEventListener('click', () => Chart.play());
  $('chartMenu').addEventListener('click', () => { const f = back; close(); f(); });
  chart.addEventListener('cancel', e => { e.preventDefault(); const f = back; close(); f(); });
  $('albumClose').addEventListener('click', () => album.close());
  album.addEventListener('click', e => { if (e.target === album) album.close(); });
})(window.AK);
