# Заявка на Poki

Что отправлять, куда и в каком порядке. Тексты на английском можно копировать как есть.

| Файл | Куда |
|---|---|
| `dist/brick-tide.zip` (собирает `node tools/poki-build.cjs`, есть и в Actions → tests → Artifacts) | сама игра: в Poki for Developers, шаг 3 |
| `screenshot-1.jpg` … `screenshot-3.jpg` (`-4` — запасной) | в форму заявки, шаг 1 |
| `thumbnail.png` (или `thumbnail-alt.png`) | обложка: в Poki for Developers, шаг 4 |

## 1. Заявка

Форма: https://developers.poki.com/guide/share

| Поле | Что писать |
|---|---|
| Full name, Email, Company/studio, Registered company, Where is your team based, Team size, Previous platforms | свои данные; студия может быть просто именем, под которым выходят игры |
| Game title | Brick Tide |
| What game engine did you use | Custom engine / framework |
| Share a playable build or gameplay video | Playable browser build |
| Build link | адрес игры, который открывается без входа |
| Has this game already been released on other platforms | No, если она нигде больше не выходила |

**Describe your game in a few sentences**

> Brick Tide is a brick breaker with real physics. You steer a floating paddle, keep the ball in play and smash stone
> bricks that crack and fall apart into pieces. Bricks swing on chains, circle in orbits and bend the path of the ball
> with their gravity. Catch the falling pieces for points: every piece you miss raises the water and lifts your paddle
> closer to the bricks. Furnaces pour lava, pistons shove whole rows, printers build new bricks and a cannon fires your
> ball right through the wall. Flying saucers drop monsters: knock the shield off one with a burning ball, hit it again and it sinks to the sea floor.
> Every fourth level is a boss fight. There are two more modes: Ships, where you break through
> the hull of a descending alien ship before it reaches you, and Puzzles: 23 hand-made levels where you aim
> every shot through mirrors, portals, a moving train and ringing bells, free a stone seahorse from a giant boulder and
> break open a haunted mirror ball.

**Why do you think your game is a good fit for Poki?**

> Anyone can start in a second: move, bounce, smash. It plays with one finger, a mouse or the keyboard, on phones,
> tablets and desktop, and the first level starts right after loading. The download is under 3 MB. Levels are short and
> generated, so they are different every game, and progress is saved. What makes it stand out from other brick
> breakers: bricks that break into real pieces, levels that move, gravity, rising water, bosses, and music that
> follows the action. The Poki SDK is already integrated. English and Russian are included, more languages are easy to add.

**Про ИИ.** Poki просит говорить об этом честно и может спросить, чем и как сделана игра, вплоть до запросов
([правила](https://developers.poki.com/guide/content-player-safety)). Фоновую картину сделал ChatGPT —
сохранить тот чат. В игре она уже не «как есть»: разобрана на слои и ожила (`tools/sky-layers.py`, `js/sky.js`).
Строки в конец описания:

> The background started as a picture generated with ChatGPT; it was then edited, upscaled, split into layers and
> animated in real time by the game's own shader (waves, engine flames, aurora, clouds, flying ships). Bricks, bosses and
> effects are drawn by the game's own code. The code was written with the help of AI (Claude) and
> is covered by automated tests. All instrument samples are CC0.

## 2. Ответ Poki

Если игра им подходит, дальше всё идёт в кабинете Poki for Developers (P4D). Как и когда они отвечают на заявку, в
документации не сказано. Соглашение подписывают позже — когда игра пройдёт все проверки из шага 4.

## 3. Загрузка сборки

1. Перетащить папку из архива в Poki Inspector (https://inspector.poki.dev) и сыграть пару уровней: он показывает
   события SDK и предупреждения.
2. Загрузить `brick-tide.zip` в P4D и попросить проверку (review).

## 4. Проверки на игроках

1. **Playtesting** — 10 записей того, как играют незнакомые люди. Посмотреть и поправить, где они застревают.
2. **Player fit test** — 500 игроков, нужна обложка. Хорошо: в среднем от 3 минут и не меньше 25 % игр дольше 3 минут.
3. **Web fit test** — около недели: как часто щёлкают по обложке и сколько играют.
4. Последняя проверка — 1–2 недели, потом выход, сначала в части стран. К выходу понадобится ещё и анимированная
   обложка (видео 1:1, 4–6 секунд).

Подробно: https://developers.poki.com/guide/how-testing-works

## Что в правилах Poki уже выполнено

- SDK: загрузка, начало и остановка игры, реклама только при возвращении в игру, ролик за «+2 жизни» по желанию; в
  рекламе звук выключен и управление не работает.
- Окна 640×360, 836×470, 1031×580, телефон стоя и лёжа, планшет; место под кнопку Poki слева вверху.
- Нет чужих ссылок, логотипов, запросов в сеть, кроме SDK; с блокировщиком рекламы и в приватном окне игра идёт.
- Прогресс хранится в браузере; страница вокруг игры от стрелок, пробела и колеса не прокручивается.
