'use strict';
// Поход «Классики»: дары моря и свой путь. Без этого файла каждый новый поход был бы тем же самым: те же десять морей по
// порядку и та же ракетка. Теперь за каждого босса море предлагает три дара, взять можно один — и до конца похода он с
// игроком. У каждого дара есть цена, и она выпадает сама: «молния — но мяч быстрее» сегодня, «молния — но ракетка уже»
// завтра. А кто победил уже FREE боссов, в новом походе сам выбирает, куда плыть: на каждой карточке — своё море со своим
// боссом. Море — это его кирпичи, машины, события, музыка и свет; трудность растёт от места в походе, а не от моря.
// Что дар делает в игре, решают вопросы внизу (has, tip, slim…), их задают game.js, flow.js, boss.js. Окно выбора — здесь же,
// разметка — в index.html (#gift). Всё хранится в записи похода (main.js saveRun).
(function (AK) {
  const { U, Seas, Shoal } = AK;
  const { clamp } = U, rand = (a, b) => a + (b - a) * Math.random();
  const FREE = 3;              // столько боссов надо победить, чтобы дальше выбирать моря самому
  const CATCH_VOLT = 6, CATCH_FIRE = 8, VOLTS = 3, FLAMES = 2; // каждый какой приём заряжает мяч, и чем
  const STICKY = 10;           // с: липкая ракетка в начале уровня

  // own — что даёт, icon — значок в index.html, glow — цвет медальона, no — с какими ценами вместе не бывает
  const GIFTS = {
    thunder: { name: 'Storm Heart', own: 'Every 6th catch charges the ball with lightning', glow: [0.45, 0.75, 1] },
    ember: { name: 'Ember Pearl', own: 'Every 8th catch sets the ball on fire', glow: [1, 0.45, 0.12] },
    twins: { name: 'Twin Tide', own: 'Every level starts with two balls', glow: [0.35, 1, 0.9] },
    depths: { name: 'Depth Charges', own: 'More charges in the wall, and they blow wider', glow: [1, 0.3, 0.2] },
    tank: { name: 'Spring Tide', own: 'The water cannon fills twice as fast', glow: [0.2, 0.7, 1] },
    core: { name: 'Anchor', own: 'The ball breaks tough bricks twice as fast', glow: [0.75, 0.8, 0.9], no: ['hard'] },
    pull: { name: 'Siren', own: 'Bonuses drift to the paddle', glow: [1, 0.45, 0.85], no: ['scarce'] },
    edge: { name: 'Razor Fin', own: 'A wider edge: from it the ball pierces 4 bricks', glow: [1, 0.95, 0.6], no: ['slim'] },
    gold: { name: 'Gold Vein', own: 'Twice as much gold for the fish', glow: [1, 0.78, 0.2] },
    wave: { name: 'Returning Wave', own: 'The sea gives back the first lost ball of a level', glow: [0.3, 0.95, 0.75] },
    sticky: { name: 'Suckers', own: 'Every level starts with a sticky paddle', glow: [0.7, 0.45, 1] },
    lucky: { name: 'Lucky Star', own: 'Bonuses fall much more often', glow: [0.55, 1, 0.4], no: ['scarce'] },
  };
  const HEART = { name: 'Mercy of the Sea', own: '+1 life', glow: [1, 0.35, 0.5] };
  // Цена. Одну и ту же море берёт не больше двух раз
  const PRICES = {
    slim: 'A narrower paddle', swift: 'A faster ball', scarce: 'Fewer bonuses', hard: 'More tough bricks',
    dark: 'Darkness in every sea', wrath: 'Angrier bosses', saucer: 'The saucer comes more often', swell: 'The sea brings more bricks',
  };
  const LIVES = 6;

  // gifts — взятое по порядку: [дар, цена]; route — пройденные и выбранные моря (null — по порядку); salt — чем этот поход
  // не похож на другие; due — уровень, перед которым море ещё должно предложить дары (0 — ничего не должно)
  const Voyage = AK.Voyage = { GIFTS, PRICES, HEART, LIVES, FREE, gifts: [], route: null, salt: 1, due: 0, changed() {} };
  let mine = new Map(), left = { volt: 0, fire: 0 }; // сколько чего взято; сколько приёмов до заряда

  function settle() {
    mine = new Map();
    for (const [g, p] of Voyage.gifts) { mine.set(g, 1); if (p) mine.set(p, (mine.get(p) || 0) + 1); }
    Seas.route = Voyage.route; Seas.salt = Voyage.salt;
    Seas.bend = ['dark', 'saucer', 'swell'].some(p => mine.has(p)) ? bend : null;
    left = { volt: CATCH_VOLT, fire: CATCH_FIRE };
  }
  const beaten = () => Shoal.have.length - Shoal.START;
  Voyage.unlocked = () => beaten() >= FREE;
  // Новый поход: сперва по порядку, потом — куда захочется
  Voyage.fresh = (free = Voyage.unlocked()) => {
    Voyage.gifts = []; Voyage.route = free ? [] : null; Voyage.salt = 1 + Math.floor(Math.random() * 99999); Voyage.due = free ? 1 : 0;
    settle();
  };
  Voyage.data = () => ({ gifts: Voyage.gifts, route: Voyage.route, salt: Voyage.salt, due: Voyage.due });
  // Из записи: только то, что бывает. Поход, начатый до даров, получает первый сразу
  Voyage.load = (s, level = 1, seed = 1) => {
    const whole = (x, hi) => Number.isInteger(x) && x >= 0 && x <= hi;
    Voyage.gifts = []; Voyage.route = null; Voyage.salt = seed; Voyage.due = 0;
    if (s && Array.isArray(s.gifts)) {
      const seen = new Set();
      for (const o of s.gifts) if (Array.isArray(o) && GIFTS[o[0]] && PRICES[o[1]] && !seen.has(o[0])) { seen.add(o[0]); Voyage.gifts.push([o[0], o[1]]); }
      if (Array.isArray(s.route) && s.route.every(x => x > 0 && whole(x, Seas.LIST.length))) Voyage.route = s.route.slice(0, 400);
      if (whole(s.salt, 99999)) Voyage.salt = s.salt;
      if (whole(s.due, 9999)) Voyage.due = s.due;
    } else if (level > Seas.STAGES) Voyage.due = level;
    settle();
  };
  // Уровень level пройден; босс — значит, перед следующим будут дары
  Voyage.passed = level => { if (level % Seas.STAGES === 0) Voyage.due = level + 1; };

  // ---------- Что предлагает море ----------
  // Всегда одно и то же, сколько ни закрывай страницу: считается от похода и уровня
  function draw(rng, list, n) {
    const a = list.slice(), out = [];
    while (a.length && out.length < n) out.push(a.splice(Math.floor(rng() * a.length), 1)[0]);
    return out;
  }
  Voyage.offer = (level = Voyage.due) => {
    const rng = U.rng(U.seedFrom(Voyage.salt, 7000 + level)), own = g => Voyage.gifts.some(o => o[0] === g), used = new Set();
    const cards = draw(rng, Object.keys(GIFTS).filter(g => !own(g)), 3).map(g => {
      const p = draw(rng, Object.keys(PRICES).filter(q => (mine.get(q) || 0) < 2 && !used.has(q) && !GIFTS[g].no?.includes(q) && !Voyage.gifts.some(o => o[1] === q && GIFTS[o[0]].no?.includes(q))), 1)[0];
      used.add(p);
      return { gift: g, price: p };
    }).filter(c => c.price);
    if (Voyage.route) { // на вольном пути вместо третьего дара бывает просто жизнь
      if (cards.length === 3 && rng() < 0.3) cards.pop();
      while (cards.length < 3) cards.push({ gift: 'heart', price: null });
      const k = Math.floor((level - 1) / Seas.STAGES), n = Seas.LIST.length, been = new Set(Voyage.route.slice(k - (k % n), k));
      const prev = Voyage.route[k - 1], to = draw(rng, Seas.LIST.map((_, i) => i + 1).filter(s => !been.has(s) && s !== prev), 3);
      cards.forEach((c, i) => { c.sea = to[i % to.length]; });
    }
    return cards;
  };
  // Взял: true — это была жизнь
  Voyage.take = card => {
    if (card?.sea) { const k = Math.floor((Voyage.due - 1) / Seas.STAGES); Voyage.route = [...Voyage.route.slice(0, k), card.sea]; }
    if (card && GIFTS[card.gift]) Voyage.gifts = [...Voyage.gifts, [card.gift, card.price]];
    Voyage.due = 0;
    settle();
    return !card || card.gift === 'heart';
  };

  // ---------- Что дары меняют ----------
  const on = G => !!G.sea && !G.demo, n = p => mine.get(p) || 0;
  Voyage.has = (G, id) => on(G) && mine.has(id);
  const times = (id, k) => G => (on(G) ? k ** n(id) : 1);
  Voyage.slim = times('slim', 0.87);        // ракетка
  Voyage.swift = times('swift', 1.1);      // мяч
  Voyage.wrath = times('wrath', 0.72);      // пауза между атаками босса
  Voyage.luck = G => (on(G) ? 0.5 ** n('scarce') * (n('lucky') ? 1.7 : 1) : 1);
  Voyage.gold = G => (Voyage.has(G, 'gold') ? 2 : 1);
  Voyage.blast = G => (Voyage.has(G, 'depths') ? 1.3 : 1);
  Voyage.tide = G => (Voyage.has(G, 'tank') ? 2 : 1);
  Voyage.heavy = (G, k) => (k.maxHp - k.plus > 1 && !k.boss && Voyage.has(G, 'core') ? 1 : 0);
  Voyage.edge = (G, tip, keen) => (Voyage.has(G, 'edge') ? { tip: tip - 0.18, keen: keen * 2 } : { tip, keen });
  // Моря с ценой: темнота на третьем уровне каждого, тарелка, больше кирпичей со дна
  function bend(o) {
    if (o.stage === Seas.STAGES) return o;
    const q = { ...o };
    if (n('dark') && !q.dark && (q.stage === 3 || (n('dark') > 1 && q.stage === 2))) { q.dark = 'glow'; q.saucer = false; q.events = q.events.slice(0, 1); }
    if (n('saucer') && !q.dark && (!q.wave || n('saucer') > 1)) { q.saucer = true; if (!q.mobs.size) q.mobs = new Set(['jelly']); }
    if (n('swell')) q.back += 0.35 * n('swell');
    return q;
  }
  // Кирпичи уровня до того, как встанут: больше взрывных — дар, больше крепких — цена
  Voyage.mix = (G, lv) => {
    if (!on(G) || lv.boss || !(n('depths') || n('hard'))) return;
    const rng = U.rng(U.seedFrom(Voyage.salt, 9000 + G.level)), boom = n('depths') ? 0.06 : 0, hard = 0.2 * n('hard');
    for (const s of [...lv.bricks, ...(lv.wave || [])]) {
      if (s.kind !== 'normal' || s.food || s.gear || s.motion?.type === 'orbit') continue;
      const x = rng();
      if (x < boom) { s.kind = 'explosive'; s.hp = 1; s.color = AK.LevelGen.colorFor('explosive', 0); }
      else if (x < boom + hard) { s.kind = 'strong'; s.hp = 2; s.color = s.color.map(c => c * 0.72); }
    }
  };
  let api = null, fresh = false, waved = false;
  Voyage.init = a => { api = a; };
  Voyage.start = () => { fresh = true; waved = false; left = { volt: CATCH_VOLT, fire: CATCH_FIRE }; };
  // Первый пуск уровня
  Voyage.launched = (G, b) => {
    if (!fresh) return;
    fresh = false;
    if (Voyage.has(G, 'sticky')) G.pw.sticky = Math.max(G.pw.sticky || 0, STICKY);
    if (Voyage.has(G, 'twins')) { api.twin(b); api.sfx('bubble', api.pan(b.x)); }
  };
  // Мяч отбит ракеткой: до заряда приёмом меньше. Заряд виден сразу — от ракетки к мячу бегут разряды или пламя
  Voyage.caught = (G, b) => {
    if (Voyage.has(G, 'thunder') && --left.volt <= 0) {
      left.volt = CATCH_VOLT; b.volt = VOLTS; b.hue = 0;
      for (const s of [-1, 1]) AK.Bumper.arc(G, G.paddle.x + s * G.paddle.hw, G.paddle.y - G.paddle.r, b.x, b.y, AK.Bumper.HUES[0]);
      api.sfx('volt', api.pan(b.x), 3);
    }
    if (Voyage.has(G, 'ember') && --left.fire <= 0) {
      left.fire = CATCH_FIRE; G.ignite(b, FLAMES, 3);
      api.sfx('ignite', api.pan(b.x)); api.sparks(b.x, b.y, 16, [1, 0.55, 0.15], 320);
    }
  };
  // Последний мяч утонул: волна выносит его обратно, раз за уровень. true — мяч спасён
  Voyage.saved = (G, b, sp) => {
    if (waved || !Voyage.has(G, 'wave') || G.balls.some(o => o !== b && !o.dead)) return false;
    waved = true;
    const a = -Math.PI / 2 + clamp((360 - b.x) / 700, -0.4, 0.4) + rand(-0.08, 0.08);
    b.y = 960; b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp; b.w = 0; b.rise = true; b.trail.length = 0; b.idle = 0;
    api.surge(b.x);
    AK.UI.banner(AK.T('THE SEA GIVES IT BACK'), AK.T('Once a level'), 1.8);
    return true;
  };

  // ---------- Окно ----------
  if (typeof document === 'undefined' || !document.getElementById('gift')) return;
  const $ = id => document.getElementById(id), T = (...a) => AK.T(...a), box = $('gift');
  const icon = id => `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><use href="#icon-${id}"/></svg>`;
  const rgb = c => `rgb(${c.map(v => Math.round(v * 255)).join()})`;
  let then = null, back = null;
  function close() {
    if (box.contains(document.activeElement)) document.activeElement.blur(); // фокус на скрытой кнопке съел бы первый пробел
    box.close();
  }
  const pick = card => { const f = then; if (!box.open) return; const life = Voyage.take(card); close(); f(life); };
  // go(life) — выбрал (life — взял жизнь); menu — «В меню» и Escape
  Voyage.show = (go, menu) => {
    then = go; back = menu;
    const free = !!Voyage.route, first = Voyage.due === 1, cards = Voyage.offer();
    $('giftNo').textContent = first ? T('A NEW VOYAGE') : T('{0} DEFEATED', T(AK.Boss.NAMES[Seas.at(Voyage.due - 1).boss]));
    $('giftName').textContent = T(free ? 'Where to?' : 'A gift of the sea');
    $('giftAsk').textContent = T(free ? 'Each sea has its own gift, and its own price' : 'Take one. Each has its price');
    $('giftCards').replaceChildren(...cards.map(c => {
      const o = GIFTS[c.gift] || HEART, b = document.createElement('button'), sea = c.sea && Seas.LIST[c.sea - 1];
      b.type = 'button'; b.style.setProperty('--c', rgb(o.glow));
      b.innerHTML = `<i>${icon('gift-' + (GIFTS[c.gift] ? c.gift : 'heart'))}</i><b>${T(o.name)}</b><span class="own">${T(o.own)}</span>`
        + (c.price ? `<span class="price">${T(PRICES[c.price])}</span>` : '')
        + (sea ? `<em>${icon('boss')}<span>${T(sea.name)} · <small>${T(AK.Boss.NAMES[sea.boss])}</small></span></em>` : '');
      b.addEventListener('click', () => pick(c));
      return b;
    }));
    $('giftNone').hidden = free;
    $('giftNone').textContent = T('No gift, +1 life');
    $('giftHave').innerHTML = Voyage.gifts.map(([g]) => `<i style="--c:${rgb(GIFTS[g].glow)}" title="${T(GIFTS[g].name)}">${icon('gift-' + g)}</i>`).join('');
    box.showModal();
    box.scrollTop = 0;
  };
  Object.defineProperty(Voyage, 'open', { get: () => box.open });
  // Что с собой: для меню паузы
  Voyage.list = el => {
    el.hidden = !Voyage.gifts.length;
    el.innerHTML = Voyage.gifts.map(([g, p]) => `<li style="--c:${rgb(GIFTS[g].glow)}">${icon('gift-' + g)}<span>${T(GIFTS[g].name)}<small>${T(PRICES[p])}</small></span></li>`).join('');
  };
  $('giftNone').addEventListener('click', () => pick(null));
  const leave = () => { const f = back; close(); f(); };
  $('giftMenu').addEventListener('click', leave);
  box.addEventListener('cancel', e => { e.preventDefault(); leave(); });
})(window.AK);
