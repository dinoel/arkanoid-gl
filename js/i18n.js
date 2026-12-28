'use strict';
// Языки. В коде и на странице текст написан по-английски, он же и ключ: AK.T('LEVEL {0}', 3). Остальные языки —
// словари ниже; чего в словаре нет, остаётся английским (это ловит tests/i18n.test.cjs). Новый язык — новый словарь.
(function (AK) {
  const RU = {
    // счёт и подписи в игре
    SCORE: 'СЧЁТ', LEVEL: 'УРОВЕНЬ', SHIP: 'КОРАБЛЬ', KEYS: 'КЛЮЧИ', SWITCH: 'РУБИЛЬНИК', HEARTS: 'СЕРДЦА', SHOTS: 'УДАРЫ',
    BELLS: 'КОЛОКОЛА', STARS: 'ЗВЁЗДЫ', LAMPS: 'ЛАМПЫ',
    'COMBO ×': 'КОМБО ×', '{0} m': '{0} м', bridge: 'рубка',
    WIDE: 'ШИРЕ', SLOW: 'МЕДЛЕННО', LASER: 'ЛАЗЕР', FIRE: 'ОГОНЬ', FISH: 'РЫБКА',
    'Drag here': 'Веди пальцем здесь', 'Let go to launch': 'Отпусти — пуск',
    '2nd finger — magnet': 'Второй палец — магнит', 'Aim on the field': 'Прицел — на поле',
    'Move the mouse': 'Двигай мышью', 'Click to launch': 'Щёлкни — пуск',
    // баннеры
    'LEVEL {0}': 'УРОВЕНЬ {0}', 'LEVEL CLEAR': 'УРОВЕНЬ ПРОЙДЕН', 'BOSS · {0}': 'БОСС · {0}', 'hit the eye': 'бей в глаз',
    '{0} DEFEATED': '{0} — ПОБЕДА', 'FINISH IT!': 'ДОБИВАЙ!', 'IT IS FURIOUS': 'ОН В ЯРОСТИ', 'It is faster now and shoots more': 'Теперь он быстрее и стреляет чаще', 'Strike the heart': 'Бей в сердце',
    'EMBER SERPENT': 'ЖАР-ЗМЕЙ', 'MOON JELLYFISH': 'ЛУННАЯ МЕДУЗА', 'NIGHT STINGRAY': 'НОЧНОЙ СКАТ', 'CYBER GORGON': 'ИИ-ГОРГОНА',
    'ABYSS ANGLER': 'ГЛУБИННЫЙ УДИЛЬЩИК', 'the lantern is its heart': 'его сердце — фонарь',
    'GOLDEN NAUTILUS': 'ЗОЛОТОЙ НАУТИЛУС', 'strike before it hides': 'бей в глаз, пока не спрятался',
    'GHOST GALLEON': 'ПРИЗРАЧНЫЙ ГАЛЕОН', 'its heart is open while it is a ghost': 'стал призраком — бей в сердце',
    'TIDE COLOSSUS': 'МОРСКОЙ КОЛОСС', 'it catches the ball: watch the dotted line': 'ловит мяч: пунктир — куда бросит',
    'AURORA PHOENIX': 'ФЕНИКС СИЯНИЯ', 'beat it, then break the egg': 'победи, а потом разбей яйцо',
    'IT LEFT AN EGG': 'ОСТАЛОСЬ ЯЙЦО', 'Break it before it hatches': 'Разбей, пока не проклюнулось',
    'CLOCKWORK SUN': 'МЕХАНИЧЕСКОЕ СОЛНЦЕ', 'the rings open when it shines': 'кольца открыты, пока оно светит',
    'FALLING SHIPS': 'КРУШЕНИЕ', 'Break through to the bridge · {0} m': 'Пробейся к рубке · {0} м',
    'BRIDGE · {0}': 'РУБКА · {0}', 'Ship {0}': 'Корабль {0}',
    'SHIP {0} DESTROYED': 'КОРАБЛЬ {0} РАЗБИТ', '+{0} · +1 life': '+{0} · +1 жизнь',
    'SHIP {0}': 'КОРАБЛЬ {0}', '{0} m to the bridge': '{0} м до рубки',
    CRUSHED: 'ЗАВАЛИЛО', 'A brick hit the paddle · −1 life': 'Кирпич по ракетке · −1 жизнь',
    GOLD: 'ЗОЛОТО', 'Catch it — or let the fish eat {0} and save your ball': 'Лови — или пусть рыбка съест {0} и спасёт мяч',
    // рыбки-помощницы и карточка перед уровнем
    Keeper: 'Вратарь', 'Saves your last ball, then rests': 'Спасает последний мяч, потом отдыхает', 'Catches every ball': 'ловит все мячи подряд',
    Courier: 'Посыльная', 'Brings back the bonuses you miss': 'Приносит упущенные бонусы', 'Digs up two bonuses': 'достаёт со дна два бонуса',
    Bubble: 'Пузырь', 'Blows a bubble: the ball falls slowly in it': 'Пускает пузырь: мяч в нём падает медленно', 'Bubble after bubble': 'пузырь за пузырём',
    Squirt: 'Струйка', 'Shoots water at the bricks': 'Бьёт по кирпичам струёй воды', 'Shoots without a break': 'бьёт без остановки',
    Puffer: 'Фугу', 'Makes the paddle wider': 'С ней ракетка шире', 'Puffs up and bounces the balls back': 'раздувается и отбивает мячи',
    Blaze: 'Огненная', 'Sets the ball on fire now and then': 'Иногда поджигает мяч', 'All the balls burn': 'горят все мячи',
    'Small Fry': 'Мальки', 'One baby fish saves one ball': 'Один малёк спасёт один мяч', 'Three babies at once': 'сразу три малька',
    '{0} IS FREE!': '{0} НА СВОБОДЕ!', 'A FISH IN A BUBBLE': 'РЫБКА В ПУЗЫРЕ', 'Beat the boss to free it': 'Победи босса — освободишь её', 'SAVED!': 'СПАСЛА!', 'The fish has your back': 'Рыбка подстрахует', 'Now the fish needs a rest': 'Теперь рыбке надо отдохнуть',
    'SEA {0} OF {1}': 'МОРЕ {0} ИЗ {1}', 'lap {0}': 'круг {0}', 'Two fish go with you': 'С тобой плывут две рыбки', 'A new fish! Tap it to take it along': 'Новая рыбка! Нажми, чтобы взять её', 'holds a fish captive': 'держит в плену рыбку',
    NEW: 'НОВАЯ', 'Take {0}': 'Взять: {0}', 'Not rescued yet': 'Ещё не спасена', 'Held captive by {0}, sea {1}': 'Её держит {0}, море {1}',
    'Choose fish': 'Выбрать рыбок', 'YOUR FISH': 'ТВОИ РЫБКИ',
    Charges: 'Взрывчатка', Glass: 'Стекло', Armour: 'Броня', Bumpers: 'Бамперы', Fan: 'Вентилятор', Lava: 'Лава', Press: 'Пресс', Printer: 'Принтер', Cannon: 'Пушка',
    'Ghost bricks': 'Призраки', 'Living bricks': 'Живые кирпичи', Steel: 'Сталь', 'Gold thief': 'Вор золота', Bomber: 'Бомбист', 'Brick guard': 'Охранник',
    'Two walls': 'Две стены', Night: 'Ночь',
    Bubbles: 'Пузыри', Squall: 'Шквал', Treasure: 'Сундук', 'High tide': 'Прилив', Whale: 'Кит',
    // события моря и удар краем ракетки
    // свита боссов
    'IT IS HUNGRY!': 'ЗМЕЙ ГОЛОДЕН!', 'It eats bricks and grows. Leave it a bomb': 'Глотает кирпичи и растёт. Оставь ему взрывной',
    'INDIGESTION!': 'НЕСВАРЕНИЕ!', 'It swallowed the bomb': 'Змей проглотил бомбу',
    'POWDER KEGS!': 'БОЧКИ С ПОРОХОМ!', 'Hit a keg: it blows up right under the ship': 'Попади в бочку — рванёт прямо под бортом',
    'ELECTRIC PEARLS!': 'ЖЕМЧУГ ПОД ТОКОМ!', 'Break a pearl and lightning strikes the jellyfish': 'Разбей жемчужину — молния ударит в медузу',
    'HERE COMES THE FLOCK!': 'СТАЯ!', 'Little rays dive at the paddle. Knock them down': 'Скатики пикируют на ракетку. Сбивай их',
    'ICE!': 'ЛЁД!', 'Three ice floes freeze the phoenix': 'Три разбитые льдины — и феникс замёрзнет', 'IT IS FROZEN!': 'ЗАМЁРЗ!',
    'BOULDERS!': 'ГЛЫБЫ!', 'Hit a boulder and it flies at the colossus': 'Отбей глыбу — полетит в колосса',
    'NINEPINS!': 'КЕГЛИ!', 'Hit the eye: it rolls into the pins and gets dizzy': 'Попади в глаз — покатится, собьёт кегли и закружится',
    'STRIKE!': 'СТРАЙК!', '{0} pins at once': 'Кеглей разом: {0}',
    'MIRRORS!': 'ЗЕРКАЛА!', 'Hide behind a mirror and she turns to stone': 'Спрячься за зеркало — окаменеет сама',
    'SHE TURNED TO STONE!': 'ОКАМЕНЕЛА!', 'Her own gaze did it. Strike!': 'От своего же взгляда. Бей!',
    'LIGHTS!': 'ФОНАРИКИ!', 'Break a lamp: it lights up the dark and blinds the angler': 'Разбей фонарик — станет светло, а удильщик ослепнет',
    'A CONSTELLATION!': 'СОЗВЕЗДИЕ!', 'Light every star and it strikes the sun': 'Зажги все звёзды — они ударят по солнцу',
    'A SHIELD!': 'ЩИТ!', 'Its guards hold it: break them': 'Его держит свита — разбей её', 'A NEW SHIELD!': 'НОВЫЙ ЩИТ!', 'THE LAST SHIELD!': 'ПОСЛЕДНИЙ ЩИТ!', 'Break it and finish the boss': 'Пробей его и добей босса',
    'HATCHED TOO EARLY!': 'ВЫЛУПИЛСЯ РАНЬШЕ СРОКА!', 'It is weak: finish it': 'Он слаб — добивай',
    'THE HEART IS BARE!': 'СЕРДЦЕ ОТКРЫТО!', 'One strike is enough': 'Хватит одного удара',
    'THE SHIELD IS DOWN!': 'ЩИТ ПРОБИТ!', 'It is dazed: strike the heart': 'Босс оглушён: бей в сердце',
    'BUBBLES!': 'ПУЗЫРИ!', 'Pop the gold. Let the mines float up to the bricks': 'Сбивай золото. Мины пусть плывут к кирпичам',
    'SQUALL!': 'ШКВАЛ!', 'Keep the paddle away from the lightning': 'Уводи ракетку из-под молний',
    'TREASURE!': 'СУНДУК!', 'Three hits open the chest. Hurry': 'Три удара — и он откроется. Скорее',
    'HIGH TIDE!': 'ПРИЛИВ!', 'The sea lifts you up to the bricks': 'Море поднимает тебя к кирпичам',
    'A WHALE!': 'КИТ!', 'Its fountain throws the ball back up': 'Его фонтан подбрасывает мяч',
    'MORE BRICKS!': 'ЕЩЁ КИРПИЧИ!', 'The sea washes them up': 'Их выносит море',
    'EDGE SHOT!': 'УДАР КРАЕМ!', 'The very tip of the paddle punches through two bricks': 'Самый кончик ракетки — и мяч пробьёт два кирпича',
    'GOLDEN FISH': 'ЗОЛОТАЯ РЫБКА', 'It will save a ball you miss': 'Поймает мяч, который ты упустишь',
    'GOOD FISH': 'УМНИЦА', 'It brings back what you miss': 'Рыбка приносит упущенные бонусы',
    'FIRE FISH': 'ОГНЕРЫБКА', 'A ball it saves flies out burning': 'Спасённый мяч вылетает огненным',
    'JET FISH': 'БРЫЗГУН', 'It shoots water at the bricks': 'Бьёт по кирпичам струёй воды',
    'PUFFER FISH': 'РЫБКА-ФУГУ', 'It covers more of the bottom': 'Раздулась и закрывает больше дна',
    'BUBBLE FISH': 'ПУЗЫРЬ-РЫБКА', 'A ball in a bubble falls slowly': 'Мяч в пузыре опускается медленно',
    'BABY FISH': 'МАЛЬКИ', 'Each one saves a ball': 'Каждый спасёт один мяч',
    '★ CRYSTAL': '★ КРИСТАЛЛ', 'Finish the level to keep the star': 'Заверши уровень, чтобы забрать звезду',
    'DOORS OPEN': 'ДВЕРИ ОТКРЫЛИСЬ', 'The ball was trapped too long': 'Мяч заперт слишком долго',
    'MUSIC ON': 'МУЗЫКА ВКЛ', 'MUSIC OFF': 'МУЗЫКА ВЫКЛ',
    '+{0} LIVES': '+{0} ЖИЗНИ', 'Keep going!': 'Играем дальше!',
    // раскладки обычных уровней
    'Brick Wall': 'Кладка', Honeycomb: 'Соты', Prisms: 'Призмы', Rings: 'Кольца', Galaxy: 'Галактика', Mosaic: 'Мозаика',
    Fortress: 'Крепость', Wave: 'Волна', Bullseye: 'Мишень', Pixels: 'Пиксели', Parquet: 'Паркет', Clockwork: 'Механизм',
    Pendulums: 'Маятники', Conveyor: 'Конвейер', Boss: 'Босс',
    'Two Walls': 'Две стены', 'First Spark': 'Первая искра', 'Stained Glass': 'Витраж', 'Shield Wall': 'Стена щитов', Pinball: 'Пинбол',
    Thunderstorm: 'Гроза', 'Sliding Gates': 'Ворота', 'Little Solar System': 'Маленькая Солнечная система', 'Treasure Chest': 'Сундук с золотом', Crossfire: 'Перекрёстный огонь',
    'The ball flies right through glass': 'Стекло мяч пролетает насквозь', 'Knock the armour off, then break the brick': 'Сбей броню — потом бей кирпич',
    'Lightning sets off the charges': 'Молния поджигает заряды', 'Two walls: the second one comes from above': 'Стены две: вторая приедет сверху',
    'The jellyfish is after the gold': 'Медуза прилетит за золотом', 'SECOND WALL': 'ВТОРАЯ СТЕНА',
    // моря
    'Ember Shallows': 'Тлеющая отмель', 'Ghost Harbour': 'Призрачная гавань', 'Moonlit Lagoon': 'Лунная лагуна', 'Windy Strait': 'Пролив ветров', 'Lava Coast': 'Лавовый берег',
    'Iron Reef': 'Железный риф', 'Clockwork Deep': 'Заводная глубина', 'Cannon Sound': 'Пушечный залив', 'Drowned City': 'Затонувший город', 'Night Ocean': 'Ночной океан',
    // головоломки
    Lighthouse: 'Маяк', 'Keys and portals': 'Ключи и порталы', 'The lighthouse is lit': 'Маяк зажжён',
    'Hit the keys by the door and in the side shafts': 'Бей по ключам у двери и в боковых шахтах',
    'HALL OPEN': 'ЗАЛ ОТКРЫТ', 'Get the ball inside and turn it to the switch': 'Заведи мяч в проём и поверни его к рубильнику',
    'PORTALS LIT': 'ПОРТАЛЫ ГОРЯТ', 'Fly into the left funnel and hit the bombs under the hearts': 'Влети в воронку слева и бей по взрывным под сердцами',
    Twins: 'Близнецы', 'Opposite orbits': 'Встречные орбиты', 'Orbits broken': 'Орбиты пробиты',
    'Aim at the hearts and wait for a gap between the blades': 'Целься в сердца и жди просвета между лопастями',
    Locks: 'Шлюзы', 'Two keys behind shutters': 'Два ключа за створками', 'Locks passed': 'Шлюзы пройдены',
    'Break both side shafts and open the middle door': 'Пробей обе боковые шахты и открой центральную дверь',
    'LOCK OPEN': 'ШЛЮЗ ОТКРЫТ', 'Hit the bomb under the hearts in the middle': 'Бей по взрывному под сердцами в центре',
    Eclipse: 'Затмение', 'Double ring with brakes': 'Двойное кольцо и тормоза', 'The eclipse is over': 'Затмение снято',
    'Side switches stop the ring of their colour': 'Боковые рубильники тормозят кольца своего цвета',
    'OUTER RING': 'ВНЕШНЕЕ КОЛЬЦО', 'Hit the blue lamp again to restart it': 'Ещё один удар по голубой лампе запустит его снова',
    'INNER RING': 'ВНУТРЕННЕЕ КОЛЬЦО', 'Hit the pink lamp again to restart it': 'Ещё один удар по розовой лампе запустит его снова',
    Mirrors: 'Зеркала', 'Bank the ray': 'Луч с отскоком', 'Every ray found its mark': 'Каждый луч нашёл цель',
    'The ray goes on after a mirror. Side lamps turn the middle one': 'Луч идёт дальше после зеркала. Лампы поворачивают среднее',
    Fuse: 'Фитиль', 'Chain reaction': 'Цепная реакция', 'The last spark got there': 'Последняя искра дошла',
    'Fire a bomb when the sparks run all the way to a heart': 'Взрывай, когда искры добегают до самого сердца',
    Express: 'Экспресс', 'Armoured train': 'Бронепоезд', 'End of the line': 'Конечная',
    'Catch the hearts in the windows. The signal stops the train': 'Лови сердца в окнах. Семафор останавливает поезд',
    Bells: 'Колокола', 'Play the tune': 'Сыграй мелодию', 'The whole tower rings': 'Звонит вся башня',
    'Ring the bells in the order of the notes. Only aimed shots count': 'Звони в колокола по нотам. Считаются только прицельные удары',
    'THE BELFRY IS OPEN': 'ЗВОННИЦА ОТКРЫТА', 'Break the hearts above the beam': 'Разбей сердца над балкой',
    Wormholes: 'Кротовые норы', 'Five rooms, six tunnels': 'Пять комнат, шесть нор', 'Out on the other side': 'Выход найден',
    'The ray flies through portals. Your place below sets the angle': 'Луч летит сквозь порталы. Угол зависит от места ракетки',
    'TUNNELS LIT': 'НОРЫ ГОРЯТ', 'Each key room now leads further in': 'Из комнат с ключами теперь есть путь дальше',
    Tides: 'Приливы', 'Blue doors, orange doors': 'Голубые и оранжевые двери', 'High water at the top': 'Вода дошла до верха',
    'Every lamp swaps the doors: blue open, orange shut, and back': 'Любая лампа меняет двери: голубые открыты — оранжевые закрыты',
    'Big Dipper': 'Большая Медведица', 'Light every star': 'Зажги все звёзды', 'The sky is lit': 'Небо зажжено',
    'A shot flips a star and its neighbours. Light all seven': 'Удар переключает звезду и её соседей. Зажги все семь',
    'ALL STARS LIT': 'ВСЕ ЗВЁЗДЫ ГОРЯТ', 'The North Star is open': 'Полярная звезда открыта',
    Kraken: 'Кракен', 'Both eyes at once': 'Оба глаза сразу', 'The Kraken goes down': 'Кракен уходит на дно',
    'Light both eyes and the jaws stay open for a few seconds': 'Зажги оба глаза, и пасть откроется на несколько секунд',
    Foundry: 'Литейная', 'Where the lava goes': 'Куда течёт лава', 'Every mould is full': 'Все формы полны',
    'The pink lamp pours lava. The other two tilt the chutes': 'Розовая лампа льёт лаву. Две другие кренят жёлоба',
    Safe: 'Сейф', 'Line up the holes': 'Дыра к дыре', 'The safe is cracked': 'Сейф вскрыт',
    'Each lamp pushes its row one step. Line up the holes': 'Лампа двигает свой ряд на шаг. Совмести дыры',
    'Print Shop': 'Типография', 'Two printers': 'Два принтера', 'Out of ink': 'Краска кончилась',
    'A printed wall comes back in seconds. Two quick shots break a printer': 'Стена печатается снова. Два быстрых удара — и принтер сломан',
    Battery: 'Батарея', 'Three cannons': 'Три пушки', 'Full broadside': 'Полный залп',
    'Land in the cannon and aim. A shell goes through five bricks': 'Попади в пушку и целься. Снаряд пробивает пять кирпичей',
    Tailwind: 'Попутный ветер', 'The ray bends': 'Луч гнётся', 'Fair winds': 'С попутным ветром',
    'The wind bends the ray. Let it carry the ball over the shelves': 'Ветер гнёт луч. Пусть занесёт мяч на полки',
    'Charge the ball': 'Заряди мяч', Jackpot: 'Джекпот',
    'Shields break after bumpers: one bolt, one bumper. Aim again in the air': 'Одна молния на щите — один бампер. Целься прямо в воздухе',
    // прицел в головоломке
    'Let go · {0} s': 'Отпусти · {0} с', 'Blocked · {0} s': 'Преграда · {0} с', 'Let go to shoot': 'Отпусти для удара',
    'Aim at the switch!': 'Целься в рубильник!', 'Aim at the bombs!': 'Целься во взрывные!',
    'Hold, aim, let go': 'Зажми, прицелься, отпусти', 'Hold to change course': 'Зажми, чтобы сменить курс',
    'Turn the ball now!': 'Поверни мяч сейчас!',
    'Bounce the ball to recharge': 'Отбей мяч для фокуса', Crystal: 'Кристалл', 'No misses': 'Без потерь',
    // меню
    PLAY: 'ИГРАТЬ', SHIPS: 'КОРАБЛИ', PUZZLES: 'ГОЛОВОЛОМКИ', 'New game': 'Новая игра', 'How to play': 'Как играть', Settings: 'Настройки',
    'Level {0}': 'Уровень {0}', 'Total stars': 'Всего звёзд', 'Choose a puzzle': 'Выбрать головоломку', Close: 'Закрыть',
    'Shots · {0}': 'Удары · {0}',
    'Hold and aim. A gold outline shows what blocks the way, a blue one shows where it will move.': 'Зажми и наведи луч. Золотой контур показывает преграду, голубой — куда она сдвинется.',
    PAUSED: 'ПАУЗА', Pause: 'Пауза', Resume: 'Продолжить', Music: 'Музыка', Menu: 'Меню', on: 'вкл', off: 'выкл',
    // конец игры
    'The last ball fell into the sea': 'Последний мяч упал в море', 'A lance hit the boat': 'В катер попало копьё', 'A rider ran into the boat': 'В катер врезался всадник', 'A brick hit the paddle': 'Кирпич раздавил ракетку', 'Bricks left: {0}': 'Осталось кирпичей: {0}',
    'GAME OVER': 'ИГРА ОКОНЧЕНА', 'NEW RECORD!': 'НОВЫЙ РЕКОРД!', 'BEST {0}': 'РЕКОРД {0}', 'BEST {0} m': 'РЕКОРД {0} м',
    'LEVEL {0} · {1}': 'УРОВЕНЬ {0} · {1}', 'SHIP {0} · {1} m · {2}': 'КОРАБЛЬ {0} · {1} м · {2}',
    'SCORE {0} · FIRED {1} · BEST GAME {2} / {3}': 'СЧЁТ {0} · ЗАЛПЫ {1} · ЛУЧШАЯ ИГРА {2} / {3}', FIRED: 'ЗАЛПЫ', 'Fired · {0}': 'Залпы · {0}',
    // «Морская кавалерия»
    'Sea Cavalry': 'Морская кавалерия', 'No ball: the boat shoots': 'Без мяча: катер стреляет', 'The parade is over': 'Парад окончен',
    'No ball here: hold to shoot': 'Мяча нет: зажми — и стреляй', 'Hold to shoot': 'Держи — огонь', 'Hold the button to shoot': 'Держи кнопку — огонь',
    'Dodge red, bounce gold back': 'Красное — мимо, золото — отбей',
    WAVE: 'ВЫХОД', 'THE CAROUSEL': 'КАРУСЕЛЬ', 'Dodge the red lances. Bounce the gold pearls back': 'От копий уходи, жемчуг отбивай',
    'THE SHIELDS': 'ЩИТЫ', 'Turtles open on the fourth beat. A puffer bursts and takes the others along': 'Черепахи открываются на четвёртый удар барабана. Рыба-ёж лопается вместе с соседями',
    'THE DRAGON': 'ДРАКОН', 'Hit it in the middle: it breaks in two': 'Бей в середину: порвётся надвое',
    'THE PARADE': 'ПАРАД', 'Fire at will! Free {0} for a life, all of them for two': 'Стреляй вволю! {0} — жизнь, все до одного — две',
    'WELL AIMED!': 'МЕТКО!', 'EVERY SINGLE ONE!': 'ВСЕ ДО ОДНОГО!', '{0} OF {1}': '{0} ИЗ {1}', 'Not enough for a life': 'На жизнь не хватило',
    'THE LANDING': 'ДЕСАНТ', 'Do not let them touch the water: they come back in twos': 'Не дай сесть на воду: вернутся вдвоём',
    'THEY LANDED': 'ДЕСАНТ НА ВОДЕ', 'Now there are two of them': 'Теперь их двое',
    'THE NETS': 'НЕВОД', 'Riders who hold a net open on the fourth beat. Hit both': 'Держащие сеть открыты на четвёртую долю. Сбей обоих',
    'ONE MORE!': 'ЕЩЁ ОДИН!', 'Hit the other one before they pick it up': 'Сбей второго, пока край не подхватили',
    'UNDER THE NET': 'ПОД СЕТЬЮ', 'A pearl tears it. Or hit both riders': 'Её рвёт жемчужина. Или сбей обоих',
    'THEY ARE COMING BACK': 'ЛЕТЯТ ОБРАТНО', 'Three shots in the net, and it throws them at you': 'Поймала три выстрела — бросает в тебя',
    'THE NIGHT WATCH': 'НОЧНОЙ ДОЗОР', 'They light up when the drum beats': 'Их видно, когда бьёт барабан',
    'THE GENERAL': 'ГЕНЕРАЛ', 'Only a pearl can burst the bubble. Then shoot!': 'Пузырь пробивает только жемчужина. Потом — огонь!',
    'THE DRUM IS SILENT': 'БАРАБАН СМОЛК', 'The ranks lose their step': 'Строй сбился с шага', 'THE BUBBLE IS BROKEN': 'ПУЗЫРЬ ЛОПНУЛ', 'Shoot!': 'Огонь!', 'FULL SALVO': 'ОБЩИЙ ЗАЛП', 'Hide where nobody rears up': 'Прячься там, где никто не встал на дыбы',
    'SCORE {0} · SHOTS {1} · BEST GAME {2} / {3}': 'СЧЁТ {0} · УДАРЫ {1} · ЛУЧШАЯ ИГРА {2} / {3}',
    // Эхо (echo.js)
    Echo: 'Эхо', 'See with your ears': 'Смотри ушами', 'The whale wakes up': 'Кит проснулся',
    'You see only what sound can reach. Strike a gong and aim while it rings': 'Видно только то, куда дошёл звук. Ударь в гонг и целься, пока он звучит',
    // Часовая башня (tower.js)
    FLOOR: 'ЭТАЖ', 'Clock Tower': 'Часовая башня', 'Toy bosses': 'Заводные боссы', 'The clock strikes twelve': 'Часы бьют двенадцать',
    'Five floors, five wind-up bosses. Each has a secret': 'Пять этажей, пять заводных боссов. У каждого свой секрет',
    'FLOOR {0} · {1}': 'ЭТАЖ {0} · {1}', 'Floor {0}': 'Этаж {0}', 'Wave {0}': 'Выход {0}', CONTINUE: 'ПРОДОЛЖИТЬ', 'FLOOR CLEARED': 'ЭТАЖ ПРОЙДЕН', '+1 life': '+1 жизнь', HINT: 'ПОДСКАЗКА',
    'It hunts whatever glows: wake a bomb and let it feed': 'Он бросается на всё, что светится: разбуди бомбу — пусть проглотит',
    'Steel mirrors and timed lamps lead to the bombs': 'К бомбам ведут зеркало и лампа, которая открывает дверь',
    'Two more bombs': 'Ещё две бомбы', 'One more bomb': 'Ещё одна бомба',
    'Two lamps at once will blind it. Remember where they are': 'Две лампы сразу его ослепят. Запомни, где они',
    'One lamp at the left wall, one at the right. Light both': 'Одна лампа у левой стены, другая у правой. Зажги обе',
    'BLINDED!': 'ОСЛЕП!', 'Strike its lantern': 'Бей в фонарь', 'LIGHTS OUT': 'СВЕТ ПОГАС', 'Twice more. The lamps burn shorter': 'Ещё два раза. Лампы горят меньше', 'One last time': 'Последний раз',
    'Turn a mirror, then hide behind it and wait for her gaze': 'Поверни зеркало, спрячься за ним и жди её взгляда',
    'Light a lamp, then stand behind its mirror': 'Зажги лампу и встань за её зеркалом', 'Light both lamps, then stand behind a mirror': 'Зажги обе лампы и встань за зеркалом',
    'TURNED TO STONE!': 'ОКАМЕНЕЛА!', 'Strike her before she wakes': 'Бей, пока не очнулась', 'SHE WOKE UP': 'ОЧНУЛАСЬ', 'Send the gaze back once more': 'Верни ей взгляд ещё раз',
    'THE MIRRORS TURNED': 'ЗЕРКАЛА ПОВЕРНУЛИСЬ', 'Now the gaze has to bounce from both': 'Теперь взгляд должен отразиться от обоих',
    'The bird is on fire, and the ball will catch it': 'Птица горит — и мяч от неё загорится',
    'Aim a burning ball at a rope: the shelves will tip and the egg will roll into the sea': 'Горящим мячом целься в верёвки: полки накренятся, и яйцо скатится в море',
    'Light the ball from the egg and aim it at a rope': 'Зажги мяч от яйца и целься в верёвку',
    'THE BALL CAUGHT FIRE': 'МЯЧ ЗАГОРЕЛСЯ', 'Aim it at a rope and it will burn through': 'Прицелься в верёвку — он её пережжёт', 'THE ROPE HOLDS': 'ВЕРЁВКА ЦЕЛА', 'Set the ball on fire first': 'Сперва подожги мяч',
    'IT LEANS THE WRONG WAY': 'НАКРЕНИЛАСЬ НЕ ТУДА', 'Burn the other rope too': 'Пережги и вторую верёвку', 'Drop it into the sea before it hatches': 'Урони его в море, пока не вылупилось',
    'IT HATCHED': 'ВЫЛУПИЛСЯ', 'Burn the bird once more': 'Сожги птицу ещё раз', 'LET IT FALL!': 'ПУСТЬ ПАДАЕТ!', 'The egg must sink': 'Яйцо должно утонуть',
    'Its planets are bombs: blow the outer ring away': 'Его планеты — бомбы: снеси ими внешнее кольцо',
    'Shoot the planets as they pass': 'Стреляй по планетам, когда они пролетают', 'THE OUTER RING IS GONE': 'ВНЕШНЕЕ КОЛЬЦО СБИТО',
    'Turn a mirror flat and lure the sun above it': 'Положи зеркало плашмя и замани солнце над ним', 'Light a lamp and stand under its mirror': 'Зажги лампу и встань под её зеркалом',
    'IT BURNED ITSELF': 'ОБЖЁГСЯ САМ', 'The mirror burst. Use the other one': 'Зеркало лопнуло. Возьми второе', 'THE HEART IS BARE': 'СЕРДЦЕ ОТКРЫТО', 'Three more hits': 'Ещё три удара',
    'TWO MORE': 'ЕЩЁ ДВА', 'ONE MORE': 'ЕЩЁ ОДИН', 'MIDNIGHT!': 'ПОЛНОЧЬ!',
    'ONE MORE TRY?': 'ПОПРОБУЙ ЕЩЁ РАЗ', 'TRY AGAIN': 'ЕЩЁ РАЗ', 'NEXT PUZZLE': 'ДАЛЬШЕ', '+{0} lives': '+{0} жизни',
    // настройки
    SETTINGS: 'НАСТРОЙКИ', 'Close settings': 'Закрыть настройки', music: 'музыка', sounds: 'звуки игры', language: 'язык',
    'big ball and bricks (from the next level)': 'крупные мяч и кирпичи (со следующего уровня)',
    graphics: 'графика', auto: 'авто', high: 'высокая', medium: 'средняя', low: 'низкая',
    // машины и тарелка
    'The furnace boils over: dodge the lava': 'Печь закипает и льёт лаву: увернись',
    'Hit the piston: it pushes the row': 'Попади в поршень — он толкнёт ряд',
    'It prints bricks until you break it': 'Он печатает кирпичи, пока его не разобьёшь',
    'The wind bends the ball. Hit the fan for a gust': 'Ветер сносит мяч. Попади в вентилятор — будет порыв',
    'Light all three bumpers. They charge the ball': 'Зажги все три бампера. Они заряжают мяч', JACKPOT: 'ДЖЕКПОТ',
    'Land in the cannon, tap to fire': 'Попади в пушку и коснись, чтобы выстрелить',
    'FLYING SAUCER': 'ЛЕТАЮЩАЯ ТАРЕЛКА', 'A burning ball or its own bomb brings it down': 'Сбить её может горящий мяч или её же бомба',
    'GOLD THIEF': 'ВОРУЕТ ЗОЛОТО', 'Shoot the jellyfish down and the gold falls back out': 'Сбей медузу, и золото высыплется обратно',
    BOMBS: 'БОМБЫ', 'Dodge them, or hit one with the ball and send it back up': 'Уворачивайся или отбей бомбу мячом вверх',
    'BRICK GUARD': 'ПАНЦИРНИК', 'It shields a brick and repairs it. Knock it off': 'Закрывает кирпич собой и чинит его. Сбей его', 'SAUCER DOWN!': 'ТАРЕЛКА СБИТА!',
    // сбои
    'Graphics were switched off by the browser. Restoring…': 'Браузер отключил графику. Восстанавливаю…',
    'Graphics did not come back. Tap here to reload.': 'Графика не вернулась. Нажми сюда, чтобы перезагрузить игру.',
    'This browser does not support WebGL2.': 'WebGL2 не поддерживается этим браузером.',
    // как играть
    'Move the paddle, keep the ball in play and break every brick.': 'Веди ракетку, не упускай мяч и разбей все кирпичи.',
    Move: 'Ракетка', 'Launch, laser': 'Пуск, лазер', Magnet: 'Магнит',
    'Mouse, finger or ← →': 'Мышь, палец или ← →', 'Click, let go or Space': 'Щелчок, отпустить палец или пробел',
    'Hold the button or a 2nd finger': 'Держать кнопку или второй палец',
    Fish: 'Рыбки', 'Two go with you, each helps in its own way. Beat a boss to free one more': 'Две плывут с тобой, и каждая помогает по-своему. Победи босса — освободишь ещё одну',
    Bricks: 'Кирпичи', 'Each ring is one more hit. The first hit on a steel plate knocks it off': 'Каждый ободок — ещё один удар. Стальную накладку сбивает первый удар в неё',
    Gold: 'Золото', 'Points. A fish that eats four nuggets does its best trick': 'Очки. Рыбка, съевшая четыре самородка, применит сильный приём',
    Shards: 'Осколки', 'Catch them: points and less water': 'Лови: это очки, и воды меньше',
    'Every fourth level. Hit the eye': 'Каждый четвёртый уровень. Бей в глаз',
    Machines: 'Машины', 'A furnace pours lava, a piston pushes its row, a printer adds bricks, a cannon fires your ball, a fan bends its path, bumpers charge it': 'Печь льёт лаву, поршень толкает ряд, принтер печатает кирпичи, пушка стреляет твоим мячом, вентилятор сдувает мяч, бамперы его заряжают',
    Saucer: 'Тарелка', 'Its monsters steal gold, drop bombs and guard bricks. Down it with a burning ball or a bomb hit back up': 'Её монстры воруют золото, бросают бомбы и закрывают кирпичи. Сбей её горящим мячом или отбитой вверх бомбой',
    Ships: 'Корабли', 'Break the hull before it reaches the paddle': 'Пробей корпус, пока он не дошёл до ракетки',
    Puzzles: 'Головоломки', 'Hold, aim, let go. Break the hearts': 'Зажми, прицелься, отпусти. Разбей сердца',
  };
  const LANGS = { ru: RU };
  const NAMES = { en: 'English', ru: 'Русский' };
  let lang = 'en';

  const fill = (s, args) => s.replace(/\{(\d)\}/g, (m, i) => (args[i] === undefined ? m : args[i]));
  AK.T = (s, ...args) => fill(LANGS[lang]?.[s] ?? s, args);
  AK.num = n => n.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US');

  // Текст страницы: у каждого узла и подписи запоминается английский оригинал, так что язык меняется на лету.
  // Знак или пробелы по краям не мешают: переводится то, что между ними.
  const ATTRS = ['aria-label', 'title', 'alt'];
  const source = new WeakMap();
  const swap = s => s.replace(/^(\s*)([\s\S]*?)(\s*)$/, (m, a, text, b) => a + (text && AK.T(text)) + b);
  function apply(root) {
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) {
      if (!n.data.trim() || n.parentNode.closest('script, style, [data-live]')) continue;
      if (!source.has(n)) source.set(n, n.data);
      n.data = swap(source.get(n));
    }
    for (const e of root.querySelectorAll(ATTRS.map(a => `[${a}]`).join())) {
      if (!source.has(e)) source.set(e, Object.fromEntries(ATTRS.map(a => [a, e.getAttribute(a)]).filter(p => p[1])));
      for (const [a, s] of Object.entries(source.get(e))) e.setAttribute(a, AK.T(s));
    }
  }
  const known = code => (code && (code === 'en' || LANGS[code]) ? code : null);
  AK.I18n = {
    NAMES, LANGS, apply,
    get lang() { return lang; },
    // Язык игрока: сначала тот, что сообщает Poki, потом язык браузера
    detect() {
      let code = '';
      try { code = window.PokiSDK?.getLanguage?.() || navigator.language || ''; } catch (e) { /* останется английский */ }
      return known(String(code).toLowerCase().split('-')[0]) || 'en';
    },
    use(code) {
      lang = known(code) || this.detect();
      if (typeof document === 'undefined') return;
      document.documentElement.lang = lang;
      apply(document.body);
    },
  };
})(window.AK);
