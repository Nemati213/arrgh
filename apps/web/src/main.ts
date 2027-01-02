import { DT } from '@slice/core';
import { Editor } from './editor.ts';
import { Game, rulesFrom } from './game.ts';
import { Hud, hideScreen, showScreen } from './hud.ts';
import { MyMethods, type Store } from './methods.ts';
import { cells, clock, deathText, lifeText, percent } from './text.ts';
import { View } from './view.ts';

/** menu: игрок ещё не вышел на поле. dead: съели, поле живёт дальше. На паузе и пока открыт код (code) всё стоит. */
type State = 'menu' | 'play' | 'pause' | 'dead' | 'code';

const canvas = document.getElementById('field') as HTMLCanvasElement;
// ?seed=5 повторяет то же поле с теми же ботами, ?dash=5&speed=120 меняет правила, чтобы попробовать их на ощупь, ?shield=5 включает пробу щита
const query = new URLSearchParams(location.search), fixed = Number(query.get('seed')), changed = rulesFrom(query);
const mine = new MyMethods(browserStore());
const newGame = (): Game => new Game(fixed || Math.floor(Math.random() * 2 ** 32), changed, mine.ready, mine.shield.method);

let game = newGame(), state: State = 'menu', button = 0, screenAt = 0;
/** Откуда открыли код, туда и вернёмся. */
let back: State = 'menu';
let mouse = { x: 1, y: 0 };
/** Чем сейчас держат рывок. Shift у Windows занят залипанием клавиш, поэтому есть и кнопка мыши. */
const holds = new Set<'key' | 'mouse' | 'button'>();
const view = new View(canvas);
const hud = new Hud(press, (on) => hold('button', on), openCode, !!game.world.rules.shield);
const editor = new Editor(mine, () => game, closeCode);

/** Браузер может запретить странице хранить данные, тогда код живёт до её закрытия. */
function browserStore(): Store | null {
  try { return localStorage; } catch { return null; }
}

function press(n: number): void { if (state === 'play') button = n; }
function hold(by: 'key' | 'mouse' | 'button', on: boolean): void { if (on) holds.add(by); else holds.delete(by); }

// ---------------------------------------------------------------- экраны

function screen(title: string, parts: (string | string[])[], ok: string): void {
  showScreen(title, parts, ok, go, openCode);
  screenAt = performance.now();
}

function go(): void {
  if (state === 'play') return;
  if (state !== 'pause') {
    // первый раз все начинают равными, а после смерти возвращаешься на то же поле
    if (state === 'menu') game = newGame();
    game.join();
    view.jumpTo(game.me);
    hud.refresh();
    button = 0;
  }
  state = 'play';
  hideScreen();
}

function pause(): void {
  holds.clear(); // отпущенную за окном клавишу страница не увидит
  if (state !== 'play') return;
  state = 'pause';
  screen('Пауза', ['Поле ждёт тебя.'], 'Дальше');
}

function openCode(tab?: number): void {
  // последние секунды перед судом только на то, чтобы запустить написанное
  if (state === 'code' || (game.world.lastCall && game.me.alive)) return;
  back = state;
  state = 'code';
  holds.clear();
  editor.open(back === 'play' || back === 'pause' ? 'В бой' : 'Готово', tab);
}

function closeCode(): void {
  if (state !== 'code') return;
  state = back;
  screenAt = performance.now();
  editor.hide();
  game.equip(mine.ready, mine.shield.method);
  hud.refresh();
  if (state === 'pause') go();
}

// ---------------------------------------------------------------- управление

function aim(e: PointerEvent): void { mouse = { x: e.clientX - innerWidth / 2, y: e.clientY - innerHeight / 2 }; }
canvas.addEventListener('pointermove', aim);
canvas.addEventListener('pointerdown', (e) => {
  aim(e);
  if (e.pointerType === 'mouse' && e.button === 0) hold('mouse', true);
});
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => hold('mouse', false));

addEventListener('keyup', (e) => { if (e.key === 'Shift') hold('key', false); });
addEventListener('keydown', (e) => {
  if (state === 'code') { // остальные клавиши нужны редактору
    if (e.key === 'Escape') closeCode();
    return;
  }
  if (e.key === 'Tab' && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    openCode();
    return;
  }
  if (e.key === 'Shift') hold('key', true);
  if (e.repeat) return;
  const digit = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
  if (digit) press(Number(digit[1]));
  else if (e.code === 'Space' || e.code === 'Enter') {
    if (state === 'play') return;
    e.preventDefault();
    if (performance.now() - screenAt > 350) go(); // чтобы не проскочить экран смерти случайно
  } else if (e.code === 'KeyP' || e.code === 'Escape') {
    if (state === 'pause') go(); else pause();
  }
});
addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
addEventListener('resize', () => view.resize());

// ---------------------------------------------------------------- цикл

let last = performance.now(), left = 0;

function frame(now: number): void {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)), { me } = game;
  last = now;
  const want = Math.hypot(mouse.x, mouse.y) > 8 ? Math.atan2(mouse.y, mouse.x) : me.dir;
  if (state === 'code') {
    game.world.think(dt);
    if (game.world.lastCall && game.me.alive) closeCode(); else editor.update();
  }
  const frozen = state === 'pause' || state === 'code';
  if (!frozen) {
    left += dt;
    for (; left >= DT; left -= DT) {
      view.show(game, game.step({ dir: want, button, dash: holds.size > 0 }));
      button = 0;
    }
    if (state === 'play' && game.over) {
      state = 'dead';
      screen('Тебя больше нет', [deathText(game.over.death), lifeText(game.over)], 'Ещё раз');
    }
  }
  view.draw(game, left / DT, frozen ? 0 : dt, state === 'play' ? want : null);
  hud.update(game, dt, view.window);
  requestAnimationFrame(frame);
}

const { rules } = game.world;
screen('Слайс', [
  ...(rules.shield ? [`Проба щита. У каждой змеи он закрывает ${cells(rules.shield)}: это фиолетовый чехол, который ездит по телу. Удар в щит ничего не отрежет, а голову ты потратишь. Попал мимо щита: хвост отвалился, а клетка, в которую ты попал, прилипла к тебе. Щит ставит код, у ботов свой, твой в последней вкладке по Tab. Чужой код можно обмануть: целься в одно место, а в последний миг сверни.`] : []),
  'Ты змея из чисел. Рули мышкой, собирай числа, они липнут к хвосту.',
  [
    'Кусай чужих в бок, но только клетки меньше твоей головы: они в зелёном кольце. Красные тебя убьют.',
    'Укус тратит голову, зато весь чужой хвост после него становится едой.',
    'Лоб в лоб побеждает большая голова.',
    'Крупная голова медленная и плохо поворачивает. Точки впереди показывают, куда ты успеешь довернуть.',
    'Голова мельче 15 притягивает еду из голубого круга.',
    'У поля нет края, а своё тело тебя не убивает.',
    'Держи Shift или кнопку мыши, и змея рванёт вчетверо быстрее. Рывок сжигает числа с хвоста и обрывает код: либо удираешь, либо сортируешь.',
    'Стрелки у края экрана показывают чужие головы: красная сильнее тебя, зелёная слабее. Стрелка пульсирует, если змея ползёт на тебя.',
  ],
  `Время от времени приходит событие: правило, под которое надо перестроить змею. На код ${clock(rules.trialTime - rules.trialRun)}, пока пишешь, часы идут. Потом ещё ${clock(rules.trialRun)}, чтобы его запустить. Не набрал нужную оценку, умер. Прошёл, получаешь клетки: чем длиннее змея, тем больше. Боты тоже.`,
  `Места в таблице по очкам. Это сумма твоих чисел, и каждая клетка длины добавляет к ней ещё ${percent(rules.longer)}.`,
  'Кнопки 1–4 запускают код, который перестраивает тело прямо на ходу: крупную в голову, сортировка, разворот, сброс хвоста. Свой код пишешь по Tab, поле на это время замирает. P ставит паузу.',
], 'Играть');
requestAnimationFrame(frame);

// заглянуть в бой из консоли, в собранной странице этого нет
if (import.meta.env.DEV) Object.assign(window, { slice: { get game() { return game; }, get state() { return state; }, view } });
