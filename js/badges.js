'use strict';
// Нашивки: сорок наград за прохождение, мастерство, время за игрой и странные поступки. Здесь — список и правила: игра
// сообщает о событиях (on), раз в кадр — сколько прошло времени (tick), а здесь решается, что заслужено. Плашка в игре и
// страница с пустыми местами — в badges-ui.js, картинки — art/patch (tools/patches/), сохраняет main.js.
// За каждые десять нашивок — новый вид ракетки (looks.js), только для красоты.
(function (AK) {
  // n — номер, он же номер картинки. how — за что дана: у обычных видно сразу, у секретных (tease) до поры только намёк
  const PATH = 'THE VOYAGE', SKILL = 'SKILL', TIME = 'TIME IN A ROW', SECRET = 'SECRETS';
  const LIST = [
    ['splash', PATH, 'First Splash', 'Break your first brick'],
    ['tamer', PATH, 'Serpent Tamer', 'Beat your first boss'],
    ['seas', PATH, 'Ten Seas', 'Beat all ten bosses'],
    ['lap', PATH, 'Around the World', 'Sail through all the seas and start the second lap'],
    ['school', PATH, 'The Whole School', 'Free all the fish'],
    ['wreck', PATH, 'Wreck of the Century', 'Bring down your first ship'],
    ['km', PATH, 'A Whole Kilometre', 'Break through 1000 m of ships in one game'],
    ['stars', PATH, 'Stargazer', 'Win every star in the puzzles'],
    ['scratch', SKILL, 'Not a Scratch', 'Beat a boss without losing a ball'],
    ['thread', SKILL, 'By a Thread', 'Beat a boss on your last life'],
    ['nose', SKILL, 'Tip of the Nose', 'Save your very last ball with the very edge of the paddle'],
    ['kaboom', SKILL, 'Kaboom', 'Blow up ten bricks with one hit'],
    ['juggler', SKILL, 'Juggler', 'Keep three balls in the air for 30 seconds'],
    ['sender', SKILL, 'Return to Sender', 'Hit the urchin’s bomb back into the saucer'],
    ['scrap', SKILL, 'Scrapyard', 'Sink three saucers in one game'],
    ['ease', SKILL, 'At Ease!', 'Free all 56 horsemen at the parade in the Sea Cavalry'],
    ['ten', TIME, 'Wet Feet', 'Play for 10 minutes in a row'],
    ['twenty', TIME, 'Seasick', 'Play for 20 minutes in a row'],
    ['thirty', TIME, 'Grew Gills', 'Play for 30 minutes in a row'],
    ['calm', SECRET, 'Dead Calm', 'Stay on pause for 30 seconds', 'The sea loves the patient'],
    ['wait', SECRET, 'Undecided', 'Hold the ball for half a minute before the launch', 'The ball can wait. But for how long?'],
    ['music', SECRET, 'Music Lover', 'Listen to the menu music for 3 minutes', 'There is an orchestra in the menu too'],
    ['whale', SECRET, 'Hush, the Whale Is Asleep', 'Listen to the whale in the Echo puzzle for a minute', 'Somebody sings in the dark'],
    ['watch', SECRET, 'Just Watching', 'Watch the whole parade without a single shot', 'Who shoots at a parade?'],
    ['statue', SECRET, 'Monument', 'Lose a game without moving the paddle', 'Standing still is a tactic too'],
    ['high', SECRET, 'Turned Up to the Max', 'Set the graphics to high yourself', 'It could look even better'],
    ['low', SECRET, 'Happiness Is Not in Pixels', 'Set the graphics to low yourself', 'Beauty is not for everyone'],
    ['silent', SECRET, 'Silent Film', 'Clear a level with the music and the sounds off', 'Films once did without sound'],
    ['lang', SECRET, 'Polyglot', 'Change the language', 'And how do others say “brick”?'],
    ['hero', SECRET, 'A True Hero', 'Read How to play to the end', 'Nobody ever reads this'],
    ['pet', SECRET, 'Who’s a Good Boy?', 'Pet a fish', 'While the ball waits on the paddle, the fish are bored'],
    ['enough', SECRET, 'Leave Me Alone', 'Pet the fish ten times in a row', 'A fish has patience too. For about ten times'],
    ['kind', SECRET, 'Kind Soul', 'Let the fish eat 15 nuggets in a row and catch none', 'Fish love gold too'],
    ['greedy', SECRET, 'Greedy', 'Catch 12 nuggets in a row before the fish get one', 'The fish can do without'],
    ['myself', SECRET, 'I Would Have Managed', 'Let a fish break the last brick', 'Sometimes a fish has the last word'],
    ['nothanks', SECRET, 'No, Thank You', 'Let five bonuses in a row go by', 'You do not have to take presents'],
    ['rod', SECRET, 'Lightning Rod', 'Get the paddle struck by lightning', 'Everybody dodges. What about you?'],
    ['stubborn', SECRET, 'Stubborn', 'Lose to a boss five times, and then beat it', 'Sixth time lucky'],
    ['owl', SECRET, 'Can’t Sleep', 'Play between 2 and 4 at night', 'Come when everybody is asleep'],
    ['hour', TIME, 'Go and Eat', 'Play for an hour in a row', 'Your soup is getting cold'],
  ].map(([id, group, name, how, tease = null], i) => ({ id, n: i + 1, group, name, how, tease }));
  const GROUPS = [PATH, SKILL, TIME, SECRET], BY = Object.fromEntries(LIST.map(o => [o.id, o]));

  const STEP = 10;                        // нашивок до следующей ракетки
  const KM = 1000, CHAIN = 10, SCRAP = 3, LOSSES = 5, PETS = 10;
  const AIR = 3, JUGGLE = 30;             // мячей в воздухе и с
  const CALM = 30, WAIT = 30, LISTEN = 180, WHALE = 60; // с: на паузе, с мячом на ракетке, в меню, у кита
  const ROW = { ten: 600, twenty: 1200, thirty: 1800, hour: 3600 };
  const KEEP = 20 * 60e3;                 // мс: перерыв короче — ещё «подряд», даже если телефон за это время выгрузил страницу
  const IDLE = 60;                        // с: дольше мяч на ракетке — уже не игра
  // Подряд за игру (роботы: сами собой выходят 8 съеденных, 8 пойманных и 2 пропущенных, у того, кто старается, — 15, 12
  // и 5; за целый уровень не ошибиться не удалось ни разу: рыбки приносят пропущенное, а золото сыплется веером)
  const SPOIL = 15, HOARD = 12, REFUSE = 5; // самородков рыбкам, самородков себе, бонусов мимо
  const STILL = 60;                       // px за игру: дрогнувший палец ещё не движение
  const EDGE = 0.88;                      // край ракетки — как у удара краем (flow.js)

  const Badges = AK.Badges = {
    LIST, GROUPS, STEP, BY,
    have: [],                             // заслуженные, по порядку
    fresh: new Set(),                     // их игрок ещё не видел на странице
    worn: 0, shown: 0,                    // какая ракетка надета и про сколько новых игрок уже знает (0 — обычная)
    row: 0,                               // с: играет подряд
    changed() {},                         // main.js: сохранить
    earned() {},                          // badges-ui.js: показать плашку
    guest: false,                         // уровень открыт по ссылке: дошёл до него не сам
    clock: () => new Date(),
    has: id => Badges.have.includes(id),
    // Сколько видов ракетки открыто, кроме обычной
    looks: () => Math.floor(Badges.have.length / STEP),
  };
  const beaten = new Set();               // побеждённые боссы
  const losses = {};                      // сколько раз проиграл боссу, пока не победил
  let own = { stars: 0, all: Infinity };  // звёзды головоломок (main.js)
  // lv — что было на уровне: hurt — потерянные мячи, loud — был слышен звук; run — подряд: самородки себе и рыбкам, бонусы мимо
  let lv = {}, run = {}, boom = 0, air = 0, calm = 0, wait = 0, menu = 0, pets = 0, moved = 0, x = null, saved = 0, played = 0;

  function give(id, quiet) {
    if (Badges.has(id)) return;
    const was = Badges.looks();
    Badges.have.push(id); Badges.fresh.add(id);
    Badges.changed();
    if (!quiet) Badges.earned(BY[id], Badges.looks() > was ? Badges.looks() : 0);
  }
  Badges.give = give;
  Badges.wear = n => { if (n >= 0 && n <= Badges.looks()) { Badges.worn = n; Badges.shown = Math.max(Badges.shown, n); Badges.changed(); } };
  // Игрок посмотрел нашивку на странице
  Badges.saw = id => { if (Badges.fresh.delete(id)) Badges.changed(); };

  // ---------- Сохранение ----------
  Badges.data = () => ({ have: Badges.have, fresh: [...Badges.fresh], worn: Badges.worn, shown: Badges.shown, beaten: [...beaten], losses, row: Math.round(Badges.row), at: played });
  // Только то, что бывает
  Badges.load = s => {
    const ids = v => (Array.isArray(v) ? [...new Set(v)].filter(id => Object.hasOwn(BY, id)) : []), whole = v => (Number.isInteger(v) && v >= 0 ? v : 0);
    Badges.have = ids(s?.have);
    Badges.fresh = new Set(ids(s?.fresh).filter(Badges.has));
    Badges.worn = Math.min(whole(s?.worn), Badges.looks()); Badges.shown = Math.min(whole(s?.shown), Badges.looks());
    beaten.clear();
    if (Array.isArray(s?.beaten)) for (const k of s.beaten) if (AK.Seas.of(k)) beaten.add(k);
    for (const { boss } of AK.Seas.LIST) losses[boss] = whole(s?.losses?.[boss]);
    played = whole(s?.at);
    Badges.row = whole(s?.row);
    saved = Badges.row;
  };
  // Что заслужено раньше, чем появились нашивки: level — уровень, до которого дошёл, depth — рекорд на кораблях, м,
  // graphics — что выбрано в настройках руками
  Badges.past = ({ level = 1, depth = 0, graphics = 'auto' }) => {
    const was = beaten.size;
    if (level > 1) give('splash', true);
    for (let s = 1; s <= AK.Seas.LIST.length && level > s * AK.Seas.STAGES; s++) { beaten.add(AK.Seas.LIST[AK.Seas.id(s - 1) - 1].boss); give('tamer', true); }
    if (level > AK.Seas.LEVELS) give('lap', true);
    if (depth >= 150) give('wreck', true);
    if (depth >= KM) give('km', true);
    if (graphics === 'high' || graphics === 'low') give(graphics, true);
    known(true);
    if (beaten.size > was) Badges.changed(); // «Новая игра» вернёт на первый уровень, а победы останутся
  };
  // Набралось ли то, что копится
  function known(quiet) {
    if (AK.Seas.LIST.every(s => beaten.has(s.boss))) give('seas', quiet);
    if (AK.Shoal.have.length === AK.Shoal.ORDER.length) give('school', quiet);
    if (own.stars >= own.all) give('stars', quiet);
  }
  // Звёзды головоломок: сколько есть и сколько всего
  Badges.stars = (stars, all, quiet) => { own = { stars, all }; known(quiet); };

  // ---------- События ----------
  const level = () => { lv = { hurt: 0, loud: false }; }, afresh = () => { run = { gold: 0, fed: 0, missed: 0 }; };
  level(); afresh();
  const loud = () => { const s = AK.S; return !s || (s.musicOn && s.music > 0) || s.sfx > 0; };
  const silent = () => { if (!lv.loud) give('silent'); };
  const ON = {
    game() { moved = 0; x = null; boom = 0; afresh(); },
    level(G) { level(); if (G.sea?.lap && !Badges.guest) give('lap'); },
    // blown — снесён взрывом
    brick(G, blown) { give('splash'); if (blown && ++boom >= CHAIN) give('kaboom'); },
    lost() { lv.hurt++; },
    // мяч отбит ракеткой, off — далеко ли от середины, в долях её половины
    paddle(G, off) { if (off > EDGE && G.lives === 1 && G.balls.length === 1) give('nose'); },
    gold() { run.fed = 0; if (++run.gold >= HOARD) give('greedy'); },
    fed() { run.gold = 0; if (++run.fed >= SPOIL) give('kind'); },
    bonus() { run.missed = 0; },
    missed() { if (++run.missed >= REFUSE) give('nothanks'); },
    bridge() { lv.hurt = 0; },
    boss(G) {
      const k = G.boss.kind;
      give('tamer');
      if (G.challenge) return; // в башне боссы уменьшенные
      beaten.add(k); known();
      if (!lv.hurt) give('scratch');
      if (G.lives === 1) give('thread');
      if (losses[k] >= LOSSES) give('stubborn');
      losses[k] = 0; Badges.changed();
    },
    fish() { known(); },
    ship() { give('wreck'); silent(); lv.loud = false; },
    clear(G) {
      if (!G.mine) silent();
      if (G.sea && G.fell?.fish) give('myself');
    },
    over(G, why) {
      const bs = G.boss;
      if (why === 'win') return;
      if (moved < STILL && !G.cav) give('statue');
      if (bs && !bs.dying && AK.Seas.of(bs.kind)) { losses[bs.kind] = (losses[bs.kind] || 0) + 1; Badges.changed(); }
    },
    bolt() { give('rod'); },
    returned() { give('sender'); },
    saucer(G) { if (G.wrecks.length >= SCRAP) give('scrap'); },
    // парад: all — освобождены все, shots — сколько выстрелов
    parade(G, { all, shots }) { if (all) give('ease'); if (!shots) give('watch'); },
    pet() { give('pet'); if (++pets >= PETS) give('enough'); },
    graphics(G, v) { if (v === 'high' || v === 'low') give(v); },
    lang() { give('lang'); },
    hero() { give('hero'); },
  };
  Badges.on = (what, G, arg) => { if (!G?.demo) ON[what](G, arg); };

  // ---------- Время ----------
  // Каждый кадр, dt — с экрана. where: 'game' — поле перед игроком, 'menu' — меню, иначе ничего не идёт (реклама, загрузка)
  Badges.tick = (G, dt, where) => {
    if (where === 'menu') { const A = AK.A; if (A.ready && A.musicOn && AK.S.music > 0 && (menu += dt) >= LISTEN) give('music'); return; }
    if (where !== 'game' || G.demo) return;
    if (G.paused) { if ((calm += dt) >= CALM) give('calm'); return; }
    calm = 0;
    if (!G.explQ.length) boom = 0;
    const serve = G.state === 'serve';
    if (!serve) pets = wait = 0;
    else if ((wait += dt) >= WAIT) { give('wait'); if (wait >= WHALE && G.puzzle?.echo) give('whale'); }
    if (G.state === 'over' || (serve && wait > IDLE)) return;
    if (loud()) lv.loud = true;
    if (G.state === 'play') {
      if (x !== null) moved += Math.abs(G.paddle.x - x);
      x = G.paddle.x;
      air = G.balls.filter(b => !b.stuck && !b.grip && !b.dead).length >= AIR ? air + dt : 0;
      if (air >= JUGGLE) give('juggler');
    } else x = null;
    if (G.mine && G.mine.depth >= KM) give('km');
    const now = Badges.clock(), rest = now - played;
    if (rest < 0 || rest > KEEP) Badges.row = saved = 0; // вернулся с обеда
    played = +now;
    Badges.row += dt;
    for (const id in ROW) if (Badges.row >= ROW[id]) give(id);
    const h = now.getHours();
    if (h === 2 || h === 3) give('owl');
    if (Badges.row - saved >= 10) { saved = Badges.row; Badges.changed(); }
  };
})(window.AK);
