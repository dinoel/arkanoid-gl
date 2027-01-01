'use strict';
// Нашивки на экране. Плашка «Новая нашивка» выезжает сверху и игру не останавливает, но ждёт, пока мяч у ракетки или
// идёт бой с боссом. Страница: у каждой нашивки своё место по её контуру; новая влетает и ложится точно в него. Там же
// выбирают ракетку. Правила — в badges.js, ракетки — в looks.js, оформление — в index.html.
(function (AK) {
  const { Badges, Looks } = AK, T = (...a) => AK.T(...a), $ = id => document.getElementById(id);
  const plate = $('patch'), page = $('patches'), roll = $('patchesRoll'), tip = $('patchTip'), overlay = $('overlay');
  const calmer = matchMedia('(prefers-reduced-motion: reduce)');
  const art = (n, empty) => 'art/patch/' + String(n).padStart(2, '0') + (empty ? 'o' : '') + '.webp';
  const tilt = n => ((n * 37) % 7 - 3) * 0.9; // пришита чуть криво, каждая по-своему
  const wait = ms => new Promise(r => setTimeout(r, ms));

  // ---------- Плашка ----------
  const LOOK = 200, PATIENCE = 12000;   // мс: как часто проверять, можно ли показать; сколько ждать, пока мячи не у ракетки
  const LOW = 560;                      // px: ниже мяч уже близко к ракетке
  const AFTER = 5;                      // проверок после конца игры: сперва — что случилось, потом — награда
  const queue = [], pic = new Image();  // картинка плашки: на странице — с первой нашивки
  pic.alt = '';
  let timer = 0, since = 0, over = 0;
  function free() {
    const G = AK.G, screen = overlay.classList.contains('hidden') ? '' : overlay.dataset.screen;
    if (document.hidden || AK.Settings.open || document.body.classList.contains('busy') || document.querySelector('dialog[open]')) return false;
    over = screen === 'over' ? over + 1 : 0;
    if (screen) return screen === 'menu' || over > AFTER;
    if (G.paused) return true;
    if (G.focus?.aim || G.focus?.slow > 0 || (G.boss && !G.boss.dying) || G.cav?.phase === 'fight') return false;
    return !G.balls.some(b => !b.stuck && b.vy > 0 && b.y > LOW) || performance.now() - since > PATIENCE;
  }
  function next() {
    clearTimeout(timer);
    if (!queue.length || plate.classList.contains('on')) return;
    if (free()) show(queue.shift()); else timer = setTimeout(next, LOOK);
  }
  function show({ badge, look }) {
    const name = plate.querySelector('b');
    plate.classList.toggle('look', !badge);
    plate.querySelector('small').textContent = T(badge ? 'New patch' : 'New paddle');
    name.textContent = T(badge ? badge.name : Looks.NAMES[look]);
    plate.style.setProperty('--n', look);
    const go = () => {
      plate.classList.toggle('slim', plate.offsetWidth < 210);
      plate.classList.add('on');
      // длинное имя — мельче, а не помещается и так — в две строки
      name.style.fontSize = ''; name.classList.remove('two');
      const size = parseFloat(getComputedStyle(name).fontSize), k = name.clientWidth / name.scrollWidth;
      if (k < 1) { if (size * k >= 14.5) name.style.fontSize = size * k + 'px'; else name.classList.add('two'); }
      if (!badge) Badges.wear(look); // надета сразу: видно, что изменилось
      AK.A.patch(!badge);
    };
    if (!badge) { go(); return; }
    // картинка грузится заранее: пустая плашка не выезжает
    pic.src = art(badge.n);
    if (!pic.isConnected) plate.insertBefore(pic, plate.querySelector('.pad'));
    pic.decode().then(go, go);
  }
  plate.addEventListener('animationend', e => {
    if (e.target !== plate) return;
    plate.classList.remove('on');
    since = performance.now();
    timer = setTimeout(next, 300);
  });
  Badges.earned = (badge, look) => {
    if (!queue.length) since = performance.now();
    queue.push({ badge });
    if (look) queue.push({ look });
    Patches.buttons();
    next();
  };

  // ---------- Страница ----------
  const cells = new Map();              // нашивка → её место
  let shown = 0, flight = 0;            // сколько нашивок уже на месте; номер полёта: страницу закрыли — прежний не продолжаем
  let touched = false;                  // игрок листает сам
  const count = () => { $('patchesCount').textContent = T('{0} of {1}', shown, Badges.LIST.length); };

  function place(o) {
    const el = document.createElement('button'), own = Badges.has(o.id), here = own && !Badges.fresh.has(o.id), secret = o.tease && !here;
    el.className = 'place' + (here ? ' own' : '');
    el.style.setProperty('--r', tilt(o.n) + 'deg');
    el.innerHTML = `<i>${here ? '' : `<img class="gap" src="${art(o.n, true)}" alt="" draggable="false">`}${own ? `<img class="sewn" src="${art(o.n)}" alt="" draggable="false">` : ''}</i><b>${secret ? '???' : T(o.name)}</b>`;
    el.addEventListener('click', () => hint(el, !Badges.has(o.id) && o.tease ? T(o.tease) : T(o.how)));
    cells.set(o.id, el);
    return el;
  }
  function paddles() {
    const box = $('patchesLooks'), open = Badges.shown;
    box.replaceChildren(...Looks.NAMES.map((name, n) => {
      const el = document.createElement('button'), on = n <= open;
      el.className = 'look' + (on ? '' : ' far') + (n === Badges.worn ? ' on' : '');
      el.style.setProperty('--n', n);
      if (on) el.setAttribute('aria-pressed', n === Badges.worn);
      el.innerHTML = on ? `<i></i><b>${T(name)}</b>` : `<i><svg viewBox="0 0 124 40" aria-hidden="true"><rect x="5" y="9" width="114" height="22" rx="11"/></svg><u>${n * Badges.STEP}</u></i><b>???</b>`;
      el.addEventListener('click', () => {
        if (n > Badges.shown) { hint(el, T('Collect {0} patches', n * Badges.STEP)); return; }
        Badges.wear(n); AK.A.patch(); hide(); paddles();
        box.children[n].focus({ preventScroll: true });
      });
      return el;
    }));
  }
  function build() {
    cells.clear();
    roll.replaceChildren();
    const looks = document.createElement('div');
    looks.id = 'patchesLooks';
    roll.append(looks);
    paddles();
    for (const g of Badges.GROUPS) {
      const h = document.createElement('h3'), box = document.createElement('div');
      h.textContent = T(g);
      box.className = 'patches';
      for (const o of Badges.LIST) if (o.group === g) box.append(place(o));
      roll.append(h, box);
    }
    roll.append(tip);
    hide();
  }

  // Намёк у места, которого коснулись: над ним, а если там край — под ним
  let asked = null;
  function hide() { tip.classList.remove('on'); asked = null; }
  function hint(el, text) {
    if (asked === el) { hide(); return; }
    asked = el;
    tip.textContent = text;
    const a = el.getBoundingClientRect(), r = roll.getBoundingClientRect(), w = tip.offsetWidth, x = a.left + a.width / 2 - r.left;
    const left = Math.max(10, Math.min(r.width - w - 10, x - w / 2)), under = a.top - tip.offsetHeight - 10 < $('patchesHead').getBoundingClientRect().bottom;
    tip.classList.toggle('under', under);
    tip.style.left = left + 'px';
    tip.style.top = (under ? a.bottom - r.top + 10 : a.top - r.top - tip.offsetHeight - 8) + 'px';
    tip.style.setProperty('--x', x - left + 'px');
    tip.classList.add('on');
  }

  // Нашивка o влетает сверху и ложится в своё место
  async function sew(o, me) {
    const el = cells.get(o.id), pic = el.querySelector('.sewn');
    await pic.decode().catch(() => {});
    const box = page.getBoundingClientRect();
    let at = el.getBoundingClientRect();
    if (!touched && (at.top < box.top + 70 || at.bottom > box.bottom - 10)) {
      page.scrollTo({ top: page.scrollTop + at.top - box.top - box.height * 0.42, behavior: calmer.matches ? 'auto' : 'smooth' });
      await wait(420);
      at = el.getBoundingClientRect();
    }
    if (me !== flight) return;
    if (!calmer.matches) {
      const x = box.left + box.width / 2 - at.left - at.width / 2, far = 'drop-shadow(0 1px 1px #000a) drop-shadow(26px 44px 20px #0007)', r = tilt(o.n);
      el.classList.add('fly');
      await pic.animate([
        { transform: `translate(${x}px, -230px) scale(2.5) rotate(${r + 26}deg)`, opacity: 0, filter: far },
        { opacity: 1, offset: 0.2 },
        { transform: `rotate(${r}deg)`, opacity: 1 },
      ], { duration: 640, easing: 'cubic-bezier(.45,.05,.4,1)' }).finished.catch(() => {});
      el.classList.remove('fly');
      if (me !== flight) return;
      pic.animate([{ transform: `rotate(${r}deg) scale(1.09)` }, { transform: `rotate(${r}deg) scale(.97)` }, { transform: `rotate(${r}deg)` }], { duration: 260 });
    }
    el.classList.add('own');
    el.querySelector('b').textContent = T(o.name);
    Badges.saw(o.id);
    shown++; count();
    $('patchesCount').animate([{ transform: 'scale(1.35)' }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
    AK.A.patch();
  }
  async function land() {
    const me = ++flight, list = Badges.LIST.filter(o => Badges.fresh.has(o.id));
    touched = false;
    if (list.length) await wait(500);
    for (const o of list) {
      if (me !== flight) return;
      await sew(o, me);
      await wait(list.length > 5 ? 60 : 220);
    }
    // ракетка, про которую игрок ещё не знает: плашки не было
    if (me !== flight || Badges.shown >= Badges.looks()) return;
    if (!touched) { page.scrollTo({ top: 0, behavior: calmer.matches ? 'auto' : 'smooth' }); await wait(500); }
    if (me !== flight) return;
    Badges.shown = Badges.looks();
    Badges.wear(Badges.looks());
    paddles();
    $('patchesLooks').children[Badges.worn].classList.add('new');
    AK.A.patch(true);
  }

  const Patches = AK.Patches = {
    get open() { return page.open; },
    show() {
      if (page.open) return;
      shown = Badges.have.length - Badges.fresh.size;
      build(); count();
      page.showModal();
      page.scrollTop = 0;
      land();
    },
    // Кнопки «Нашивки»: сколько есть и сколько новых, ещё не виденных на странице
    buttons() {
      const n = Badges.fresh.size, extra = n ? ` <u>+${n}</u>` : '';
      $('badges').innerHTML = `${T('Patches')} ${Badges.have.length}/${Badges.LIST.length}${extra}`;
      $('pauseBadges').innerHTML = `${T('Patches')} <b>${Badges.have.length}/${Badges.LIST.length}</b>${extra}`;
      $('overBadges').innerHTML = `${T('Patches')}${extra}`;
      $('overBadges').hidden = !n;
    },
  };
  $('patchesClose').addEventListener('click', () => page.close());
  page.addEventListener('close', () => { flight++; Patches.buttons(); next(); });
  page.addEventListener('click', e => { if (e.target === page) page.close(); else if (!e.target.closest('button')) hide(); });
  for (const type of ['pointerdown', 'wheel', 'keydown']) page.addEventListener(type, () => { touched = true; }, { passive: true });
  // Плашку можно нажать, когда не до мяча: откроется страница
  plate.addEventListener('click', () => { if (!overlay.classList.contains('hidden') || AK.G.paused) Patches.show(); });
})(window.AK);
